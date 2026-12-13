'use server';

import { revalidatePath } from 'next/cache';
import { requerirAdmin } from '@/lib/sesion';

function refrescar() {
  revalidatePath('/admin/financieras', 'layout');
  revalidatePath('/beneficios');
}

const lista = (v: FormDataEntryValue | null) =>
  String(v ?? '')
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);
const texto = (f: FormData, k: string) => String(f.get(k) ?? '').trim();
const num = (f: FormData, k: string) => {
  const t = texto(f, k).replace(/\./g, '').replace(',', '.');
  return t === '' ? 0 : Number(t);
};
const numONull = (f: FormData, k: string) => {
  const n = num(f, k);
  return n > 0 ? Math.round(n) : null;
};
const fechaONull = (f: FormData, k: string) => texto(f, k) || null;
const url = (f: FormData, k: string) => {
  const u = texto(f, k);
  if (!u) return '';
  return /^https:\/\//i.test(u) ? u : `https://${u.replace(/^http:\/\//i, '')}`;
};

// ── Entidades ──────────────────────────────────────────────
export async function guardarEntidad(f: FormData): Promise<{ id?: string; error?: string }> {
  const { supabase, user } = await requerirAdmin();
  const id = texto(f, 'id');
  const fila = {
    nombre: texto(f, 'nombre'),
    tipo: texto(f, 'tipo'),
    logo_path: texto(f, 'logo_path') || null,
    logo_autorizado: f.get('logo_autorizado') === 'on',
    tarjetas: lista(f.get('tarjetas')),
    procesadoras: lista(f.get('procesadoras')),
    convenio: texto(f, 'convenio'),
    condiciones: texto(f, 'condiciones'),
    convenio_desde: fechaONull(f, 'convenio_desde'),
    convenio_hasta: fechaONull(f, 'convenio_hasta'),
    costo_procesamiento_pct: num(f, 'costo_procesamiento_pct'),
    costo_financiero_pct: num(f, 'costo_financiero_pct'),
    acreditacion_dias: Math.round(num(f, 'acreditacion_dias')),
    contacto_nombre: texto(f, 'contacto_nombre'),
    contacto_telefono: texto(f, 'contacto_telefono'),
    contacto_email: texto(f, 'contacto_email'),
    sitio_url: url(f, 'sitio_url'),
    integracion: texto(f, 'integracion') || 'sin_contacto',
    notas: texto(f, 'notas'),
  };
  if (fila.nombre.length < 2) return { error: 'Escribí el nombre de la entidad.' };
  const r = id
    ? await supabase.from('entidades_financieras').update(fila).eq('id', id).select('id').single()
    : await supabase.from('entidades_financieras').insert({ ...fila, creado_por: user.id }).select('id').single();
  if (r.error) return { error: r.error.message.includes('nombre_idx') ? 'Ya hay una entidad con ese nombre.' : r.error.message };
  refrescar();
  return { id: r.data.id as string };
}

export async function estadoEntidad(f: FormData) {
  const { supabase } = await requerirAdmin();
  await supabase.from('entidades_financieras').update({ estado: texto(f, 'estado') === 'suspendida' ? 'suspendida' : 'activa' }).eq('id', texto(f, 'id'));
  refrescar();
}

// ── Promociones bancarias ──────────────────────────────────
export async function guardarPromo(f: FormData): Promise<{ id?: string; error?: string }> {
  const { supabase, user } = await requerirAdmin();
  const id = texto(f, 'id');
  const marcados = (prefijo: string) =>
    Array.from(f.keys())
      .filter((k) => k.startsWith(prefijo))
      .map((k) => k.slice(prefijo.length));
  const fila = {
    nombre: texto(f, 'nombre'),
    entidad_id: texto(f, 'entidad_id'),
    tipo: texto(f, 'tipo'),
    tarjetas: lista(f.get('tarjetas')),
    procesadora: texto(f, 'procesadora'),
    medios: marcados('medio_'),
    descuento_pct: num(f, 'descuento_pct'),
    reintegro_pct: num(f, 'reintegro_pct'),
    monto_fijo_gs: Math.round(num(f, 'monto_fijo_gs')),
    compra_minima_gs: Math.round(num(f, 'compra_minima_gs')),
    tope_operacion_gs: numONull(f, 'tope_operacion_gs'),
    tope_cliente_gs: numONull(f, 'tope_cliente_gs'),
    tope_mensual_gs: numONull(f, 'tope_mensual_gs'),
    max_operaciones: numONull(f, 'max_operaciones'),
    presupuesto_gs: numONull(f, 'presupuesto_gs'),
    dias: marcados('dia_').map(Number),
    hora_desde: texto(f, 'hora_desde') || null,
    hora_hasta: texto(f, 'hora_hasta') || null,
    categorias: marcados('cat_'),
    tiendas: f.getAll('tiendas').map(String).filter(Boolean),
    modalidades: marcados('mod_'),
    cuotas: marcados('cuota_').map(Number),
    segmento: texto(f, 'segmento') || 'todos',
    desde: texto(f, 'desde') || undefined,
    hasta: fechaONull(f, 'hasta'),
    acumula_multiplica: f.get('acumula_multiplica') === 'on',
    acumula_club: f.get('acumula_club') === 'on',
    acumula_cupones: f.get('acumula_cupones') === 'on',
    acreditacion_dias: numONull(f, 'acreditacion_dias'),
    financia_entidad_pct: num(f, 'financia_entidad_pct'),
    financia_tienda_pct: num(f, 'financia_tienda_pct'),
    financia_pasamanos_pct: num(f, 'financia_pasamanos_pct'),
    financia_otro_pct: num(f, 'financia_otro_pct'),
    financia_otro_nombre: texto(f, 'financia_otro_nombre'),
    costos_adicionales: texto(f, 'costos_adicionales'),
    condiciones: texto(f, 'condiciones'),
    enlace_url: url(f, 'enlace_url'),
    autorizacion_comercial: f.get('autorizacion_comercial') === 'on',
    compatibilidad_tecnica: f.get('compatibilidad_tecnica') === 'on',
    abierta_tiendas: f.get('abierta_tiendas') === 'on',
  };
  if (!fila.entidad_id) return { error: 'Elegí la entidad.' };
  if (!fila.modalidades.length) return { error: 'Marcá al menos dónde aplica (catálogo, mayoristas, envíos…).' };
  const suma = fila.financia_entidad_pct + fila.financia_tienda_pct + fila.financia_pasamanos_pct + fila.financia_otro_pct;
  if (Math.abs(suma - 100) > 0.001) return { error: `Quién la paga tiene que sumar 100% (ahora suma ${suma}%).` };
  if (fila.tipo === 'descuento' && !fila.descuento_pct && !fila.monto_fijo_gs) return { error: 'Poné el % de descuento o el monto fijo.' };
  if (fila.tipo === 'reintegro' && !fila.reintegro_pct && !fila.monto_fijo_gs) return { error: 'Poné el % de reintegro o el monto fijo.' };
  if (fila.tipo === 'cuotas' && !fila.cuotas.length) return { error: 'Marcá en cuántas cuotas.' };
  // Si se edita una publicada y se le saca la autorización, vuelve a "aprobada" en lugar de fallar
  const r = id
    ? await supabase.from('promociones_bancarias').update(fila).eq('id', id).select('id').single()
    : await supabase.from('promociones_bancarias').insert({ ...fila, creado_por: user.id }).select('id').single();
  if (r.error) {
    if (r.error.message.includes('check4') || r.error.message.includes('autorizacion'))
      return { error: 'Está publicada: para sacarle la autorización o la compatibilidad, primero pausala.' };
    return { error: r.error.message };
  }
  refrescar();
  return { id: r.data.id as string };
}

export async function estadoPromo(f: FormData): Promise<{ error?: string }> {
  const { supabase } = await requerirAdmin();
  const estado = texto(f, 'estado');
  if (!['borrador', 'aprobada', 'publicada', 'pausada', 'finalizada'].includes(estado)) return { error: 'Estado inválido' };
  const { error } = await supabase.from('promociones_bancarias').update({ estado }).eq('id', texto(f, 'id'));
  refrescar();
  if (error) {
    if (/check/.test(error.message)) return { error: 'Para publicarla marcá "Autorización comercial" y "Compatibilidad técnica confirmada".' };
    return { error: error.message };
  }
  return {};
}

export async function cuotasVisibles(f: FormData) {
  const { supabase } = await requerirAdmin();
  await supabase.from('ajustes').upsert({ clave: 'fin_cuotas_visibles', valor: f.get('valor') === '1' ? 1 : 0 });
  refrescar();
}

// ── Costos y rentabilidad (0055) ───────────────────────────
const CLAVES_COSTOS = ['fin_cobro_tarjeta_pct', 'fin_cobro_debito_pct', 'fin_cobro_qr_pct', 'fin_cobro_transferencia_pct', 'fin_envio_margen_obj_gs', 'fin_reserva_pct'];

export async function guardarCostos(f: FormData) {
  const { supabase } = await requerirAdmin();
  const filas = CLAVES_COSTOS.filter((k) => f.has(k)).map((clave) => ({ clave, valor: Math.max(0, num(f, clave)) }));
  if (filas.some((x) => x.clave.endsWith('_pct') && x.valor >= 50)) return;
  await supabase.from('ajustes').upsert(filas);
  refrescar();
}

export async function guardarCostoEnvio(f: FormData) {
  const { supabase } = await requerirAdmin();
  const costo = texto(f, 'costo_gs');
  await supabase
    .from('tarifas_envio')
    .update({ costo_gs: costo === '' ? null : Math.max(0, Math.round(num(f, 'costo_gs'))) })
    .eq('codigo', texto(f, 'codigo'));
  refrescar();
}

export async function calcularRentabilidad(d: {
  venta: number; comision: number; envioCobrado: number; envioCosto: number; medio: string; subsidio: number; financiero: number;
}): Promise<Record<string, number | boolean> | { error: string }> {
  const { supabase } = await requerirAdmin();
  const { data, error } = await supabase.rpc('rentabilidad_operacion', {
    p_venta_gs: d.venta, p_comision_pct: d.comision, p_envio_cobrado_gs: d.envioCobrado, p_envio_costo_gs: d.envioCosto,
    p_medio: d.medio, p_subsidio_gs: d.subsidio, p_costo_financiero_pct: d.financiero,
  });
  if (error) return { error: error.message };
  return data as Record<string, number | boolean>;
}

// ── Tiendas en campañas: el admin puede excluir o volver a habilitar ──
export async function estadoAdhesion(f: FormData) {
  const { supabase } = await requerirAdmin();
  const estado = texto(f, 'estado') === 'excluida' ? 'excluida' : 'retirada';
  await supabase
    .from('promo_bancaria_tiendas')
    .update({ estado, actualizada_en: new Date().toISOString() })
    .eq('promo_id', texto(f, 'promo'))
    .eq('vendedor_id', texto(f, 'vendedor'));
  refrescar();
}

// ── Productos de las entidades y referidos (0056) ──────────
export async function guardarProducto(f: FormData): Promise<{ id?: string; error?: string }> {
  const { supabase, user } = await requerirAdmin();
  const id = texto(f, 'id');
  const publico = f.getAll('publico').map(String).filter((p) => ['compradores', 'comerciantes', 'proveedores'].includes(p));
  const fila = {
    entidad_id: texto(f, 'entidad_id'),
    tipo: texto(f, 'tipo') || 'otro',
    titulo: texto(f, 'titulo'),
    descripcion: texto(f, 'descripcion'),
    requisitos: texto(f, 'requisitos'),
    publico,
    enlace_url: url(f, 'enlace_url'),
    codigo_referido: texto(f, 'codigo_referido'),
    param_referido: texto(f, 'param_referido'),
    param_seguimiento: texto(f, 'param_seguimiento'),
    autorizado: f.get('autorizado') === 'on',
    remunerado: f.get('remunerado') === 'on',
    remuneracion: texto(f, 'remuneracion'),
    desde: fechaONull(f, 'desde'),
    hasta: fechaONull(f, 'hasta'),
    orden: Math.round(num(f, 'orden')),
  };
  if (!fila.entidad_id) return { error: 'Elegí la entidad.' };
  if (fila.titulo.length < 3) return { error: 'Escribí el título del producto.' };
  if (!publico.length) return { error: 'Elegí para quién es (compradores, tiendas o proveedores).' };
  if (!/^[A-Za-z0-9_.-]{0,60}$/.test(fila.codigo_referido)) return { error: 'El código de referido solo puede tener letras, números, guion, punto o guion bajo.' };
  if (!/^[A-Za-z0-9_]{0,30}$/.test(fila.param_referido) || !/^[A-Za-z0-9_]{0,30}$/.test(fila.param_seguimiento))
    return { error: 'Los nombres de parámetro solo pueden tener letras, números o guion bajo (por ejemplo: ref, subid).' };
  const r = id
    ? await supabase.from('productos_financieros').update(fila).eq('id', id).select('id, estado').single()
    : await supabase.from('productos_financieros').insert({ ...fila, creado_por: user.id }).select('id, estado').single();
  if (r.error) {
    if (r.error.message.includes('check1') || r.error.message.includes('productos_financieros_check'))
      return { error: 'Para dejarlo publicado tiene que tener enlace oficial y la autorización de la entidad tildada.' };
    return { error: r.error.message };
  }
  refrescar();
  revalidatePath('/vender/emprende');
  return { id: r.data.id as string };
}

export async function estadoProducto(f: FormData): Promise<{ error?: string }> {
  const { supabase } = await requerirAdmin();
  const estado = texto(f, 'estado');
  if (!['borrador', 'publicado', 'pausado'].includes(estado)) return { error: 'Estado inválido' };
  const { error } = await supabase.from('productos_financieros').update({ estado }).eq('id', texto(f, 'id'));
  refrescar();
  revalidatePath('/vender/emprende');
  return error ? { error: error.message.includes('check') ? 'Falta el enlace oficial o la autorización de la entidad.' : error.message } : {};
}

export async function estadoDerivacion(f: FormData) {
  const { supabase } = await requerirAdmin();
  const estado = texto(f, 'estado');
  if (!['derivado', 'confirmado', 'rechazado'].includes(estado)) return;
  await supabase.from('derivaciones_financieras').update({ estado, estado_en: new Date().toISOString() }).eq('id', Number(texto(f, 'id')));
  refrescar();
}

export async function guardarIngresoReferido(f: FormData): Promise<{ error?: string }> {
  const { supabase, user } = await requerirAdmin();
  const periodo = texto(f, 'periodo'); // AAAA-MM
  if (!/^\d{4}-\d{2}$/.test(periodo)) return { error: 'Elegí el mes.' };
  const monto = Math.round(num(f, 'monto_gs'));
  if (!(monto > 0)) return { error: 'Escribí el monto.' };
  const { error } = await supabase.from('ingresos_referidos').insert({
    entidad_id: texto(f, 'entidad_id'),
    producto_id: texto(f, 'producto_id') || null,
    periodo: `${periodo}-01`,
    clientes: Math.round(num(f, 'clientes')),
    monto_gs: monto,
    factura: texto(f, 'factura'),
    nota: texto(f, 'nota'),
    creado_por: user.id,
  });
  refrescar();
  return error ? { error: error.message } : {};
}

export async function estadoIngresoReferido(f: FormData) {
  const { supabase } = await requerirAdmin();
  const estado = texto(f, 'estado');
  if (!['a_cobrar', 'cobrado', 'anulado'].includes(estado)) return;
  await supabase
    .from('ingresos_referidos')
    .update({ estado, cobrado_en: estado === 'cobrado' ? new Date().toISOString().slice(0, 10) : null })
    .eq('id', texto(f, 'id'));
  refrescar();
}

// ── Cobros y estados del dinero (0057) ─────────────────────
export async function transicionPago(f: FormData): Promise<{ error?: string }> {
  const { supabase } = await requerirAdmin();
  const monto = Math.round(num(f, 'monto'));
  const { error } = await supabase.rpc('pago_transicion', {
    p_pago: texto(f, 'id'),
    p_estado: texto(f, 'estado'),
    p_monto: monto > 0 ? monto : null,
    p_nota: texto(f, 'nota'),
  });
  revalidatePath('/admin/financieras', 'layout');
  revalidatePath('/admin/liquidaciones');
  return error ? { error: error.message } : {};
}

export async function pasarelaTarjeta(f: FormData) {
  const { supabase } = await requerirAdmin();
  const { PASARELAS } = await import('@/lib/pagos/pasarela');
  const activar = f.get('valor') === '1' && PASARELAS.bancard.configurada();
  await supabase.from('ajustes').upsert({ clave: 'fin_pasarela_tarjeta', valor: activar ? 1 : 0 });
  revalidatePath('/admin/financieras', 'layout');
}
