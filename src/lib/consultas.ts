import type { TipoBeneficio } from './club';
import { crearClienteServidor } from '@/lib/supabase/server';
import type { Prenda, Tienda } from '@/lib/tipos';
import { COLORES, GENEROS_PERFIL, tienePreferencias, tiposPara, type Preferencias } from '@/lib/catalogo';

export type FiltrosCatalogo = {
  q?: string;
  categoria?: string;
  /** Uno o varios talles separados por coma */
  talle?: string;
  /** Tipo de prenda (remera, jean, championes…), ver TIPOS_PRENDA */
  tipo?: string;
  /** Marca exacta, sin distinguir mayúsculas (varias separadas por coma) */
  marca?: string;
  /** Uno o varios de COLORES[].valor, separados por coma */
  color?: string;
  /** Uno o varios estados, separados por coma */
  estado?: string;
  /** Uno o varios de ORIGENES_PRENDA[].valor (nuevo, outlet, segunda_mano…), separados por coma */
  origen?: string;
  /** Calzado de 'mujer' u 'hombre' (incluye los unisex) */
  genero?: string;
  precioMin?: number;
  precioMax?: number;
  /** Solo prendas cuyo vendedor declaró que no tienen detalles */
  sinDetalles?: boolean;
  orden?: 'recientes' | 'menor' | 'mayor';
  vendedor?: string;
  /** Pasamanos Club (0043): solo prendas de Tiendas Club */
  club?: boolean;
  /** Solo prendas con descuento Club de al menos este % */
  clubMinPct?: number;
  /** Ciudad del vendedor (texto, sin distinguir mayúsculas) */
  ciudad?: string;
  /** Solo prendas en acceso anticipado Club (0044) */
  anticipado?: boolean;
  limite?: number;
};

/** Otras prendas de la misma tienda en el mismo talle, para sugerir en la ficha */
/**
 * Más prendas del mismo vendedor para la ficha (Pasamanos Multiplica): primero las de su talle, después las de la
 * misma categoría y, dentro de cada grupo, las de precio más parecido.
 */
export async function consultarSugerencias(
  p: { id: string; vendedor_id: string; talle: string; categoria?: string; precio_gs?: number },
  limite = 12,
): Promise<Prenda[]> {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) return [];
  const supabase = crearClienteServidor();
  const { data, error } = await supabase
    .from('catalogo')
    .select('*')
    .eq('vendedor_id', p.vendedor_id)
    .eq('estado', 'activa')
    .neq('id', p.id)
    .order('publicada_en', { ascending: false })
    .limit(60);
  if (error) {
    console.error('sugerencias', error.message);
    return [];
  }
  const precio = p.precio_gs ?? 0;
  const puntaje = (x: Prenda) => (x.talle === p.talle ? 0 : x.categoria === p.categoria ? 1 : 2);
  return ((data ?? []) as Prenda[])
    .sort((a, b) => puntaje(a) - puntaje(b) || Math.abs(a.precio_gs - precio) - Math.abs(b.precio_gs - precio))
    .slice(0, limite);
}

/** Perfumes y Relojes también muestran los que se publicaron en Premium u Ofertas */
function filtroCategoria(categoria: string) {
  const base = `categoria.eq."${categoria.replace(/["\\]/g, '')}"`;
  return ['perfumes', 'relojes'].includes(categoria) ? `${base},tipo.in.(${tiposPara(categoria).filter((t) => t.grupo !== 'todos').map((t) => t.valor).join(',')})` : base;
}

export async function consultarCatalogo(f: FiltrosCatalogo = {}): Promise<Prenda[]> {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) return [];
  const supabase = crearClienteServidor();
  let consulta = supabase.from('catalogo').select('*').eq('estado', 'activa');
  if (f.vendedor) consulta = consulta.eq('vendedor_id', f.vendedor);
  if (f.categoria) consulta = consulta.or(filtroCategoria(f.categoria));
  // Talle, estado, origen, marca y color admiten varias opciones a la vez (separadas por coma): alcanza con una
  const talles = valoresFiltro(f.talle);
  const estados = valoresFiltro(f.estado);
  const origenes = valoresFiltro(f.origen);
  if (talles.length) consulta = consulta.in('talle', talles);
  if (estados.length) consulta = consulta.in('estado_prenda', estados);
  if (origenes.length) consulta = consulta.in('origen', origenes);
  if (f.genero === 'mujer' || f.genero === 'hombre') consulta = consulta.in('genero', [f.genero, 'unisex']);
  if (f.genero === 'ninos') consulta = consulta.eq('genero', 'ninos');
  if (f.club) consulta = consulta.eq('tienda_club', true);
  if (f.clubMinPct) consulta = consulta.eq('club_tipo', 'pct').gte('club_valor', f.clubMinPct);
  if (f.anticipado) consulta = consulta.gt('club_anticipado_hasta', new Date().toISOString());
  if (f.ciudad) consulta = consulta.ilike('vendedor_ciudad', escaparLike(f.ciudad.trim()));
  if (f.sinDetalles) consulta = consulta.contains('detalles', ['sin_detalles']);
  if (f.tipo) consulta = consulta.eq('tipo', f.tipo);
  const marcas = valoresFiltro(f.marca);
  if (marcas.length === 1) consulta = consulta.ilike('marca', escaparLike(marcas[0]));
  if (f.precioMin) consulta = consulta.gte('precio_gs', f.precioMin);
  if (f.precioMax) consulta = consulta.lte('precio_gs', f.precioMax);
  // Texto libre y color se combinan en un solo `or` (PostgREST no admite dos)
  const grupos: string[] = [];
  if (f.q) {
    const t = f.q.replace(/[%,()*\\]/g, ' ').trim();
    if (t) grupos.push(`titulo.ilike.%${t}%,marca.ilike.%${t}%,descripcion.ilike.%${t}%,color.ilike.%${t}%`);
  }
  // Varias marcas: cualquiera de ellas (entre comillas, por si traen espacios o paréntesis)
  if (marcas.length > 1) grupos.push(marcas.map((m) => `marca.ilike."${escaparLike(m).replace(/[\\"]/g, (c) => `\\${c}`)}"`).join(','));
  const colores = COLORES.filter((c) => valoresFiltro(f.color).includes(c.valor));
  if (colores.length) grupos.push(colores.flatMap((c) => c.raices).map((r) => `color.ilike.%${r}%`).join(','));
  if (grupos.length === 1) consulta = consulta.or(grupos[0]);
  else if (grupos.length > 1) consulta = consulta.or(`and(${grupos.map((g) => `or(${g})`).join(',')})`);
  if (f.orden === 'menor') consulta = consulta.order('precio_gs', { ascending: true });
  else if (f.orden === 'mayor') consulta = consulta.order('precio_gs', { ascending: false });
  // Por defecto: lo más reciente, sin ventaja por plan (así los Ocasionales no quedan enterrados
  // cuando haya muchas tiendas pagas). Los destacados van aparte, en una franja limitada (consultarDestacados).
  // Dentro de una tienda sí van primero sus destacados.
  else if (f.vendedor) consulta = consulta.order('destacada', { ascending: false }).order('publicada_en', { ascending: false });
  else consulta = consulta.order('publicada_en', { ascending: false });
  const { data, error } = await consulta.limit(f.limite ?? 60);
  if (error) {
    console.error('catalogo', error.message);
    return [];
  }
  return (data ?? []) as Prenda[];
}

/** "S,M" → ['S', 'M'] (los filtros de Explorar admiten varias opciones separadas por coma) */
function valoresFiltro(v?: string) {
  return (v ?? '').split(',').map((x) => x.trim()).filter(Boolean);
}

/** Escapa % y _ para que ilike compare el texto tal cual */
function escaparLike(t: string) {
  return t.replace(/[\\%_]/g, (c) => `\\${c}`);
}

/** Marcas con prendas activas (las más publicadas primero). Con `categoria`, solo las de esa categoría. */
export async function consultarMarcas(categoria?: string, limite = 40): Promise<{ marca: string; cantidad: number }[]> {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) return [];
  const supabase = crearClienteServidor();
  let consulta = supabase.from('marcas_catalogo').select('marca, cantidad');
  if (categoria) consulta = consulta.eq('categoria', categoria);
  const { data, error } = await consulta.limit(1000);
  if (error) {
    console.error('marcas', error.message);
    return [];
  }
  // Sin categoría vienen repetidas por categoría: se suman
  const total = new Map<string, { marca: string; cantidad: number }>();
  for (const m of (data ?? []) as { marca: string; cantidad: number }[]) {
    const k = m.marca.toLowerCase();
    const prev = total.get(k);
    if (prev) prev.cantidad += m.cantidad;
    else total.set(k, { marca: m.marca, cantidad: m.cantidad });
  }
  return Array.from(total.values())
    .sort((a, b) => b.cantidad - a.cantidad || a.marca.localeCompare(b.marca, 'es'))
    .slice(0, limite);
}

/** Tiendas con página propia (las que destacan primero). Con `ciudad`, solo las de esa ciudad. */
export async function consultarTiendas(f: { ciudad?: string; soloPremium?: boolean; limite?: number } = {}): Promise<Tienda[]> {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) return [];
  const supabase = crearClienteServidor();
  let consulta = supabase.from('tiendas').select('*');
  if (f.soloPremium) consulta = consulta.eq('premium', true);
  const { data, error } = await consulta
    .order('premium', { ascending: false })
    .order('prendas_activas', { ascending: false })
    .limit(200);
  if (error) {
    console.error('tiendas', error.message);
    return [];
  }
  let tiendas = (data ?? []) as Tienda[];
  if (f.ciudad) tiendas = tiendas.filter((t) => mismaCiudad(t.ciudad, f.ciudad!));
  return tiendas.slice(0, f.limite ?? 200);
}

/** Compara ciudades escritas a mano: sin mayúsculas, tildes ni espacios de más. */
export function normalizarCiudad(c: string) {
  return c.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

export function mismaCiudad(a: string, b: string) {
  return normalizarCiudad(a) === normalizarCiudad(b);
}

/** Lista para filtros de PostgREST: cada valor entre comillas ("US 8.5", "EUR 38") */
function listaPgrst(xs: string[]) {
  return `(${xs.map((x) => `"${x.replace(/["\\]/g, '')}"`).join(',')})`;
}

/**
 * "Para vos" (0025): prendas de su talle, para quien busca y de lo que le interesa.
 * Si con los talles salen pocas, prueba sin talles. Sin preferencias devuelve [].
 */
export async function consultarParaVos(p: Preferencias, limite = 10): Promise<Prenda[]> {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !tienePreferencias(p)) return [];
  const supabase = crearClienteServidor();

  const buscar = async (conTalles: boolean) => {
    let consulta = supabase.from('catalogo').select('*').eq('estado', 'activa');
    if (p.intereses.length) consulta = consulta.in('tipo', p.intereses);
    const grupos: string[] = [];
    if (p.generos.length) {
      // Saca las categorías de los otros (Mujer/Hombre/Niños) y el calzado que no es para quien busca
      const otras = GENEROS_PERFIL.map((g) => g.valor).filter((g) => !p.generos.includes(g));
      if (otras.length) grupos.push(`categoria.not.in.(${otras.join(',')})`);
      const generosCalzado = p.generos; // 0043: también hay calzado de niños
      if (generosCalzado.length) grupos.push(`categoria.not.in.(calzados,perfumes,relojes),genero.in.${listaPgrst([...generosCalzado, 'unisex', ''])}`);
    }
    if (conTalles) {
      if (p.talles_ropa.length) grupos.push(`categoria.in.(calzados,accesorios,perfumes,relojes),talle.in.${listaPgrst([...p.talles_ropa, 'Único'])}`);
      if (p.talles_calzado.length) grupos.push(`categoria.neq.calzados,talle.in.${listaPgrst(p.talles_calzado)}`);
    }
    if (grupos.length) consulta = consulta.or(`and(${grupos.map((g) => `or(${g})`).join(',')})`);
    const { data, error } = await consulta.order('publicada_en', { ascending: false }).limit(limite);
    if (error) {
      console.error('para vos', error.message);
      return [];
    }
    return (data ?? []) as Prenda[];
  };

  const conTalles = await buscar(true);
  if (conTalles.length >= 4 || (!p.talles_ropa.length && !p.talles_calzado.length)) return conTalles;
  const sinTalles = await buscar(false);
  return sinTalles.length > conTalles.length ? sinTalles : conTalles;
}

/**
 * Franja de destacados (Explorar y portada): como mucho `limite` prendas y una por tienda,
 * elegidas al azar entre las destacadas de cada tienda, así rotan y ninguna tienda la acapara.
 */
export async function consultarDestacados(f: { categoria?: string; tipo?: string } = {}, limite = 8): Promise<Prenda[]> {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) return [];
  const supabase = crearClienteServidor();
  let consulta = supabase.from('catalogo').select('*').eq('estado', 'activa').eq('destacada', true);
  if (f.categoria) consulta = consulta.or(filtroCategoria(f.categoria));
  if (f.tipo) consulta = consulta.eq('tipo', f.tipo);
  const { data, error } = await consulta.order('publicada_en', { ascending: false }).limit(300);
  if (error) {
    console.error('destacados', error.message);
    return [];
  }
  const mezclar = <T,>(xs: T[]) => xs.map((x) => [Math.random(), x] as const).sort((a, b) => a[0] - b[0]).map(([, x]) => x);
  const porTienda = new Map<string, Prenda>();
  for (const p of mezclar((data ?? []) as Prenda[])) if (!porTienda.has(p.vendedor_id)) porTienda.set(p.vendedor_id, p);
  return [...porTienda.values()].slice(0, limite);
}

/** Para las tarjetas de tiendas de la portada: 3 fotos recientes y el descuento de la 2ª prenda de cada tienda. */
export async function consultarVitrinaTiendas(ids: string[]): Promise<Record<string, { fotos: string[]; pct2: number }>> {
  const vitrina: Record<string, { fotos: string[]; pct2: number }> = Object.fromEntries(ids.map((id) => [id, { fotos: [], pct2: 0 }]));
  if (!ids.length || !process.env.NEXT_PUBLIC_SUPABASE_URL) return vitrina;
  const supabase = crearClienteServidor();
  const [{ data: prendas }, { data: desc }] = await Promise.all([
    supabase.from('catalogo').select('vendedor_id, fotos').in('vendedor_id', ids).eq('estado', 'activa').order('publicada_en', { ascending: false }).limit(ids.length * 12),
    supabase.rpc('descuentos_cantidad', { p_vendedores: ids }),
  ]);
  for (const p of (prendas ?? []) as { vendedor_id: string; fotos: string[] | null }[]) {
    const v = vitrina[p.vendedor_id];
    if (v && v.fotos.length < 3 && p.fotos?.[0]) v.fotos.push(p.fotos[0]);
  }
  for (const d of (desc ?? []) as { vendedor_id: string; pct_2: unknown }[]) {
    if (vitrina[d.vendedor_id]) vitrina[d.vendedor_id].pct2 = Number(d.pct_2) || 0;
  }
  return vitrina;
}

export type TiendaClub = {
  vendedor_id: string;
  alias: string;
  slug: string;
  ciudad: string;
  verificada: boolean;
  destacada: boolean;
  prendas_activas: number;
  beneficios: { id: string; nombre: string; descripcion: string; tipo: TipoBeneficio; valor: number; minimo_gs: number; tope_gs: number | null; hasta: string | null; prendas: number; categorias: string[] | null; acumula_multiplica: boolean; departamentos?: string[] | null; ciudades?: string[] | null }[];
};

/** Tiendas Club con sus beneficios corriendo (0043). Destacadas primero. Sin la migración, lista vacía. */
export async function consultarTiendasClub(vendedor?: string): Promise<TiendaClub[]> {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) return [];
  const supabase = crearClienteServidor();
  const { data, error } = await supabase.rpc('club_tiendas_detalle', { p_vendedor: vendedor ?? null });
  if (error) {
    console.error('tiendas club', error.message);
    return [];
  }
  return (data ?? []) as TiendaClub[];
}

/**
 * Fotos reales para las categorías visuales de la portada (rediseño 2.0): la prenda activa más
 * reciente de cada categoría (las destacadas primero). Accesorios junta un reloj y una cartera para
 * que se vea unisex. Si una categoría no tiene prendas, queda sin foto y se muestra su ícono.
 */
export async function consultarFotosCategorias(): Promise<Record<string, string[]>> {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) return {};
  const supabase = crearClienteServidor();
  const una = async (filtro: { categoria?: string; tipo?: string }) => {
    let c = supabase.from('catalogo').select('fotos').eq('estado', 'activa');
    if (filtro.categoria) c = c.eq('categoria', filtro.categoria);
    if (filtro.tipo) c = c.eq('tipo', filtro.tipo);
    const { data } = await c.order('destacada', { ascending: false }).order('publicada_en', { ascending: false }).limit(1);
    return ((data?.[0]?.fotos as string[] | undefined) ?? [])[0] ?? null;
  };
  const [mujer, hombre, ninos, calzados, reloj, cartera, accesorio] = await Promise.all([
    una({ categoria: 'mujer' }),
    una({ categoria: 'hombre' }),
    una({ categoria: 'ninos' }),
    una({ categoria: 'calzados' }),
    una({ tipo: 'reloj' }),
    una({ tipo: 'cartera' }),
    una({ categoria: 'accesorios' }),
  ]);
  const lista = (...xs: (string | null)[]) => xs.filter((x): x is string => !!x);
  const automaticas: Record<string, string[]> = {
    mujer: lista(mujer),
    hombre: lista(hombre),
    ninos: lista(ninos),
    calzados: lista(calzados),
    accesorios: reloj && cartera ? [reloj, cartera] : lista(reloj ?? cartera ?? accesorio),
  };
  // Las que eligió el admin (0076) ganan; sin la migración corrida, quedan las automáticas
  const elegidas = await consultarCategoriasInicio();
  return { ...automaticas, ...elegidas };
}

/** Fotos de categorías del inicio elegidas en Admin → Marketing → Categorías del inicio (0076). */
export async function consultarCategoriasInicio(): Promise<Record<string, string[]>> {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) return {};
  const { data, error } = await crearClienteServidor().from('categorias_inicio').select('slug, fotos');
  if (error) return {};
  return Object.fromEntries((data ?? []).filter((x) => x.fotos?.length).map((x) => [x.slug as string, x.fotos as string[]]));
}
