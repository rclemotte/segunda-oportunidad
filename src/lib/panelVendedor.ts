import type { SupabaseClient } from '@supabase/supabase-js';

/** Insignias de los íconos del panel del vendedor: rojo = tareas pendientes (número), naranja = alerta ("!"). */
export type Insignia = { tipo: 'pendiente'; n: number } | { tipo: 'alerta' };
export type Insignias = Partial<Record<string, Insignia>>;

/** Falta que el vendedor acuerde el horario de retiro (insignia de Pedidos) */
export const ESTADOS_POR_COORDINAR = ['coordinar_vendedor', 'preparar_envio'];
/** Retiro o entrega en curso (insignia de Envíos) */
export const ESTADOS_EN_ENVIO = ['coordinar_comprador', 'generar_envio', 'en_camino'];
/** Una publicación rechazada se marca en el ícono estos días; el motivo se ve 30 días en Mis prendas */
const DIAS_RECHAZO = 7;
const DIA = 86400000;

export type VentaPanel = {
  id: string;
  estado: string;
  subtotal_gs: number;
  comision_gs: number;
  creado_en: string;
  metodo_envio: string;
  ciudad_destino: string;
  pedido_items: { prenda_id: string; titulo: string; foto: string | null; precio_gs: number }[];
};

/** La API devuelve hasta 1.000 filas por pedido: sigue pidiendo hasta traer todas. */
export async function traerTodas<T>(pagina: (desde: number, hasta: number) => PromiseLike<{ data: unknown[] | null }>): Promise<T[]> {
  const filas: T[] = [];
  for (let desde = 0; desde < 20000; desde += 1000) {
    const { data } = await pagina(desde, desde + 999);
    filas.push(...((data ?? []) as T[]));
    if ((data?.length ?? 0) < 1000) break;
  }
  return filas;
}

/** Mensajes sin leer que recibió como vendedor (consultas y chats de ventas, 0086) */
export async function mensajesDeClientes(supabase: SupabaseClient): Promise<number> {
  const { data } = await supabase.rpc('mis_conversaciones');
  return ((data ?? []) as { rol: string; no_leidos: number }[]).filter((c) => c.rol === 'vendedor').reduce((s, c) => s + c.no_leidos, 0);
}

type VendedorDatos = { departamento?: string | null; foto_perfil?: string | null; foto_portada?: string | null };
type Retiro = { direccion_retiro?: string | null; horarios_retiro?: string | null; lat_retiro?: number | null } | null;

/** Datos de la tienda sin completar, con el lugar donde se cargan. Las columnas que no existen no se piden. */
export function faltantesTienda(v: VendedorDatos, retiro: Retiro, muestraTienda: boolean): { texto: string; href: string }[] {
  const falta: { texto: string; href: string }[] = [];
  const vacio = (campo: 'direccion_retiro' | 'horarios_retiro' | 'lat_retiro') => !!retiro && campo in retiro && (retiro[campo] ?? '') === '';
  if (vacio('lat_retiro')) falta.push({ texto: 'el punto de retiro en el mapa', href: '/vender/ubicacion' });
  if (vacio('direccion_retiro')) falta.push({ texto: 'la dirección de retiro', href: '/vender/ubicacion' });
  if (vacio('horarios_retiro')) falta.push({ texto: 'los horarios de retiro', href: '/vender/ubicacion' });
  if (!v.departamento) falta.push({ texto: 'tu departamento', href: '/vender/datos' });
  if (muestraTienda && !v.foto_perfil) falta.push({ texto: 'el logo de tu tienda', href: '/vender/tienda#fotos' });
  if (muestraTienda && !v.foto_portada) falta.push({ texto: 'la portada de tu tienda', href: '/vender/tienda#fotos' });
  return falta;
}

/** "el logo, la portada y tu departamento" */
export function enumerar(partes: string[]) {
  return partes.length < 2 ? partes.join('') : `${partes.slice(0, -1).join(', ')} y ${partes[partes.length - 1]}`;
}

/** Cobros frenados por una incidencia o un reclamo (0041) */
export async function cobrosFrenados(supabase: SupabaseClient, userId: string): Promise<number> {
  const { data } = await supabase.rpc('liq_ventas', { p_vendedor: userId, p_dias: 90 });
  return ((data ?? []) as { estado: string }[]).filter((v) => v.estado === 'suspendida' || v.estado === 'reclamo').length;
}

export const pendiente = (n: number): Insignia | undefined => (n > 0 ? { tipo: 'pendiente', n } : undefined);
export const alerta = (si: boolean): Insignia | undefined => (si ? { tipo: 'alerta' } : undefined);

/** Cuenta las novedades reales de cada herramienta. Si una consulta falla (migración sin correr), esa insignia no sale. */
export async function cargarInsignias(
  supabase: SupabaseClient,
  userId: string,
  d: {
    prendas: { estado: string; vence_en: string | null }[];
    ventas: { estado: string }[];
    ofertas: number;
    faltanDatos: boolean;
    kycRechazado: boolean;
    sinCuenta: boolean;
    clubEstado?: string | null;
  },
): Promise<Insignias> {
  const ahora = Date.now();
  const hace = (dias: number) => new Date(ahora - dias * DIA).toISOString();
  const [rechazadas, mensajes, frenados, incidencias, anuncios] = await Promise.all([
    supabase
      .from('prendas')
      .select('id', { count: 'exact', head: true })
      .eq('vendedor_id', userId)
      .eq('estado', 'retirada')
      .not('rechazo_motivo', 'is', null)
      .gte('rechazada_en', hace(DIAS_RECHAZO)),
    mensajesDeClientes(supabase),
    cobrosFrenados(supabase, userId),
    supabase
      .from('incidencias')
      .select('id, pedidos!inner(vendedor_id)', { count: 'exact', head: true })
      .eq('pedidos.vendedor_id', userId)
      .in('estado', ['abierta', 'en_gestion']),
    supabase
      .from('ads_campanas')
      .select('estado, revisada_en, ads_anunciantes!inner(perfil_id)')
      .eq('ads_anunciantes.perfil_id', userId)
      .in('estado', ['pendiente_pago', 'rechazada']),
  ]);
  const vencen = d.prendas.filter(
    (p) => p.estado === 'vencida' || (p.estado === 'activa' && !!p.vence_en && new Date(p.vence_en).getTime() - ahora <= 2 * DIA),
  ).length;
  const campanas = (anuncios.data ?? []) as { estado: string; revisada_en: string | null }[];
  const cuantas = (estados: string[]) => d.ventas.filter((v) => estados.includes(v.estado)).length;

  return {
    prendas: pendiente(vencen + (rechazadas.count ?? 0)),
    pedidos: pendiente(cuantas(ESTADOS_POR_COORDINAR)),
    finanzas: alerta(frenados > 0 || d.kycRechazado || d.sinCuenta),
    clientes: pendiente(mensajes),
    tienda: alerta(d.faltanDatos),
    ads:
      pendiente(campanas.filter((c) => c.estado === 'pendiente_pago').length) ??
      alerta(campanas.some((c) => c.estado === 'rechazada' && !!c.revisada_en && c.revisada_en >= hace(DIAS_RECHAZO))),
    club: alerta(d.clubEstado === 'rechazada' || d.clubEstado === 'suspendida'),
    envios: pendiente(cuantas(ESTADOS_EN_ENVIO)) ?? alerta((incidencias.count ?? 0) > 0),
    ofertas: pendiente(d.ofertas),
  };
}
