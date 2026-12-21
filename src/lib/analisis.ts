// Admin → Hoy → Análisis del negocio (0093). Filtros en la dirección (?genero=mujer&edad=25_34…),
// así cualquier vista se puede guardar, compartir o abrir en otra pestaña.
import { CATEGORIAS, DEPARTAMENTOS, PLANES_DEFECTO, TIPOS_PRENDA, nombreEnvio } from '@/lib/catalogo';
import { RANGOS_EDAD } from '@/lib/edad';
import { GENEROS } from '@/lib/genero';

export type Params = Record<string, string | undefined>;

/** Filtros que viajan a la base */
export const CLAVES_FILTRO = ['desde', 'hasta', 'agrupar', 'departamento', 'genero', 'edad', 'quien', 'plan', 'vendedor', 'categoria', 'tipo'] as const;
/** Todo lo que se conserva en la dirección al moverse por la página */
export const CLAVES_URL = [...CLAVES_FILTRO, 'periodo', 'ver', 'q', 'orden', 'pag', 'nuevos', 'metrica'] as const;

export const PERIODOS = [
  { valor: 'hoy', nombre: 'Hoy' },
  { valor: '7', nombre: '7 días' },
  { valor: '30', nombre: '30 días' },
  { valor: '90', nombre: '90 días' },
  { valor: 'mes', nombre: 'Este mes' },
  { valor: 'anio', nombre: 'Este año' },
  { valor: 'todo', nombre: 'Desde el inicio' },
] as const;

export const QUIEN = [
  { valor: 'compradores', nombre: 'Compradores (compraron alguna vez)' },
  { valor: 'vendedores', nombre: 'Vendedores (tienen tienda)' },
  { valor: 'solo_registrados', nombre: 'Solo registrados (ni compran ni venden)' },
] as const;

export const AGRUPAR = [
  { valor: 'dia', nombre: 'Por día' },
  { valor: 'semana', nombre: 'Por semana' },
  { valor: 'mes', nombre: 'Por mes' },
] as const;

export const VISTAS = [
  { valor: 'personas', nombre: 'Personas' },
  { valor: 'compras', nombre: 'Compras' },
  { valor: 'ventas', nombre: 'Prendas vendidas' },
  { valor: 'vendedores', nombre: 'Tiendas' },
  { valor: 'publicaciones', nombre: 'Publicaciones' },
] as const;
export type Vista = (typeof VISTAS)[number]['valor'];

export const ORDENES: Record<Vista, { valor: string; nombre: string }[]> = {
  personas: [
    { valor: '', nombre: 'Más nuevas primero' },
    { valor: 'monto', nombre: 'Más compraron (Gs.)' },
    { valor: 'compras', nombre: 'Más compras' },
    { valor: 'visitas', nombre: 'Más visitas' },
    { valor: 'nombre', nombre: 'Nombre A-Z' },
  ],
  compras: [
    { valor: '', nombre: 'Más nuevas primero' },
    { valor: 'monto', nombre: 'Mayor total' },
  ],
  ventas: [
    { valor: '', nombre: 'Más nuevas primero' },
    { valor: 'monto', nombre: 'Mayor monto' },
  ],
  vendedores: [
    { valor: '', nombre: 'Más vendieron' },
    { valor: 'activas', nombre: 'Más publicaciones activas' },
    { valor: 'nombre', nombre: 'Nombre A-Z' },
  ],
  publicaciones: [
    { valor: '', nombre: 'Más nuevas primero' },
    { valor: 'monto', nombre: 'Mayor precio' },
  ],
};

export const METRICAS = [
  { valor: 'compras', nombre: 'Compras', vista: 'compras' },
  { valor: 'ventas', nombre: 'Prendas vendidas', vista: 'ventas' },
  { valor: 'monto', nombre: 'Monto vendido', vista: 'ventas' },
  { valor: 'registros', nombre: 'Registros', vista: 'personas' },
  { valor: 'activos', nombre: 'Personas que entraron', vista: 'personas' },
  { valor: 'visitas', nombre: 'Visitas', vista: 'personas' },
  { valor: 'publicaciones', nombre: 'Publicaciones', vista: 'publicaciones' },
] as const;
export type Metrica = (typeof METRICAS)[number]['valor'];

export const POR_PAGINA = 50;

// ── Nombres para mostrar ──
const SIN_DATO = 'Sin dato';
export const nombreEdad = (c: string) => RANGOS_EDAD.find((r) => r.clave === c)?.nombre ?? SIN_DATO;
export const nombreGeneroA = (c: string) => GENEROS.find((g) => g.valor === c)?.nombre ?? SIN_DATO;
export const nombreDepto = (c: string) => (!c || c === 'sin_dato' ? SIN_DATO : c);
export const nombreCategoria = (c: string) => CATEGORIAS.find((x) => x.slug === c)?.nombre ?? (c === 'sin_dato' ? SIN_DATO : c);
export const nombreTipo = (c: string) => TIPOS_PRENDA.find((x) => x.valor === c)?.nombre ?? (c === 'sin_dato' ? SIN_DATO : c);
export const nombrePlanA = (c: string) => PLANES_DEFECTO[c as keyof typeof PLANES_DEFECTO]?.nombre ?? c;
export const nombreQuien = (c: string) => QUIEN.find((x) => x.valor === c)?.nombre.split(' (')[0] ?? c;
export { nombreEnvio };

/** Opciones de cada filtro para los desplegables */
export const OPCIONES: Record<string, { valor: string; nombre: string }[]> = {
  departamento: [...DEPARTAMENTOS.map((d) => ({ valor: d, nombre: d })), { valor: 'sin_dato', nombre: SIN_DATO }],
  genero: [...GENEROS.map((g) => ({ valor: g.valor as string, nombre: g.nombre })), { valor: 'sin_dato', nombre: SIN_DATO }],
  edad: [...RANGOS_EDAD.map((r) => ({ valor: r.clave as string, nombre: r.nombre })), { valor: 'sin_dato', nombre: SIN_DATO }],
  quien: QUIEN.map((q) => ({ valor: q.valor, nombre: q.nombre })),
  plan: (['ninguno', 'emprende', 'pro'] as const).map((p) => ({ valor: p, nombre: PLANES_DEFECTO[p].nombre })),
  categoria: CATEGORIAS.map((c) => ({ valor: c.slug, nombre: c.nombre })),
  tipo: TIPOS_PRENDA.map((t) => ({ valor: t.valor, nombre: t.nombre })),
};

export const ETIQUETA_FILTRO: Record<string, string> = {
  departamento: 'Departamento',
  genero: 'Género',
  edad: 'Edad',
  quien: 'Quiénes',
  plan: 'Plan',
  vendedor: 'Tienda',
  categoria: 'Categoría',
  tipo: 'Tipo de prenda',
};

export function nombreValor(clave: string, valor: string): string {
  switch (clave) {
    case 'departamento': return nombreDepto(valor);
    case 'genero': return nombreGeneroA(valor);
    case 'edad': return nombreEdad(valor);
    case 'quien': return nombreQuien(valor);
    case 'plan': return nombrePlanA(valor);
    case 'categoria': return nombreCategoria(valor);
    case 'tipo': return nombreTipo(valor);
    default: return valor;
  }
}

// ── Fechas (hora de Paraguay) ──
export function hoyPy(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Asuncion' }).format(new Date());
}
function restarDias(iso: string, dias: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - dias);
  return d.toISOString().slice(0, 10);
}
const esFecha = (s?: string) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);

/** Período elegido: un atajo (?periodo=30) o un rango propio (?desde=…&hasta=…) */
export function periodo(sp: Params): { desde: string; hasta: string; periodo: string } {
  const hoy = hoyPy();
  if (esFecha(sp.desde) || esFecha(sp.hasta)) {
    const hasta = esFecha(sp.hasta) && sp.hasta! <= hoy ? sp.hasta! : hoy;
    const desde = esFecha(sp.desde) ? sp.desde! : restarDias(hasta, 29);
    return { desde: desde > hasta ? hasta : desde, hasta, periodo: 'rango' };
  }
  const p = PERIODOS.some((x) => x.valor === sp.periodo) ? sp.periodo! : '30';
  switch (p) {
    case 'hoy': return { desde: hoy, hasta: hoy, periodo: p };
    case 'mes': return { desde: `${hoy.slice(0, 8)}01`, hasta: hoy, periodo: p };
    case 'anio': return { desde: `${hoy.slice(0, 4)}-01-01`, hasta: hoy, periodo: p };
    case 'todo': return { desde: '2025-11-01', hasta: hoy, periodo: p };
    default: return { desde: restarDias(hoy, Number(p) - 1), hasta: hoy, periodo: p };
  }
}

/** Filtros para admin_analisis / admin_analisis_detalle */
export function filtrosBase(sp: Params): Record<string, string> {
  const { desde, hasta } = periodo(sp);
  const f: Record<string, string> = { desde, hasta };
  for (const k of CLAVES_FILTRO) if (k !== 'desde' && k !== 'hasta' && sp[k]) f[k] = sp[k]!;
  for (const k of ['q', 'orden', 'nuevos'] as const) if (sp[k]) f[k] = sp[k]!;
  return f;
}

export function vistaDe(sp: Params): Vista {
  return VISTAS.some((v) => v.valor === sp.ver) ? (sp.ver as Vista) : 'compras';
}

/** Arma la dirección con los parámetros actuales + cambios (undefined/'' borra). Cambiar algo vuelve a la página 1. */
export function enlace(sp: Params, cambios: Params = {}, base = '/admin/analisis'): string {
  const q = new URLSearchParams();
  const todo: Params = { ...sp, ...cambios };
  if (!('pag' in cambios)) delete todo.pag;
  // Un rango propio reemplaza al atajo y viceversa
  if ('periodo' in cambios) {
    delete todo.desde;
    delete todo.hasta;
  }
  if ('desde' in cambios || 'hasta' in cambios) delete todo.periodo;
  for (const k of CLAVES_URL) {
    const v = todo[k];
    if (v) q.set(k, v);
  }
  if (cambios.persona) q.set('persona', cambios.persona);
  const s = q.toString();
  return s ? `${base}?${s}` : base;
}

// ── Formatos ──
export const n = (x: unknown) => Number(x) || 0;
export const mil = (x: number) => Math.round(x).toLocaleString('es-PY').replace(/,/g, '.');
/** Gs. en corto para los gráficos: 1,2 M · 350 mil */
export function gsCorto(x: number): string {
  if (x >= 1_000_000) return `${(x / 1_000_000).toFixed(x >= 10_000_000 ? 0 : 1).replace('.', ',')} M`;
  if (x >= 1_000) return `${Math.round(x / 1_000)} mil`;
  return String(Math.round(x));
}
const DIAS_SEMANA = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
export function etiquetaPeriodo(iso: string, agrupar: string, largo = false): string {
  const [a, m, d] = iso.split('-').map(Number);
  const f = new Date(Date.UTC(a, m - 1, d));
  if (agrupar === 'mes') return `${MESES[m - 1]}${largo ? ` ${a}` : ''}`;
  const dm = `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}`;
  if (agrupar === 'semana') return largo ? `semana del ${dm}` : dm;
  return largo ? `${DIAS_SEMANA[f.getUTCDay()]} ${dm}` : dm;
}
/** Último día de un período de la serie (para filtrar al hacer clic en una barra) */
export function finPeriodo(inicio: string, agrupar: string): string {
  const d = new Date(`${inicio}T12:00:00Z`);
  if (agrupar === 'semana') d.setUTCDate(d.getUTCDate() + 6);
  else if (agrupar === 'mes') {
    d.setUTCMonth(d.getUTCMonth() + 1, 1);
    d.setUTCDate(0);
  }
  return d.toISOString().slice(0, 10);
}

// ── Tipos de lo que devuelve la base ──
export type Kpis = Record<
  | 'usuarios' | 'usuarios_nuevos' | 'activos' | 'visitas' | 'fichas' | 'compras' | 'compras_aprobadas' | 'compras_rechazadas'
  | 'compradores' | 'compradores_aprobados' | 'prendas_vendidas' | 'monto' | 'comision' | 'ticket' | 'vendedores'
  | 'vendedores_nuevos' | 'vendedores_con_ventas' | 'vendedores_con_publicaciones' | 'publicaciones_nuevas' | 'publicaciones_activas',
  number
>;
export type PuntoSerie = { inicio: string } & Record<Metrica, number>;
export type CortePersona = { clave: string; personas: number; compradores: number; monto: number };
export type CorteProducto = { clave: string; publicaciones: number; activas: number; ventas: number; monto: number };
export type Analisis = {
  filtros: { desde: string; hasta: string; agrupar: 'dia' | 'semana' | 'mes' };
  kpis: Kpis;
  serie: PuntoSerie[];
  cortes: {
    edad: CortePersona[];
    genero: CortePersona[];
    departamento: CortePersona[];
    plan: { clave: string; vendedores: number; ventas: number; monto: number }[];
    categoria: CorteProducto[];
    tipo: CorteProducto[];
    envio: { clave: string; pedidos: number; ventas: number; monto: number }[];
  };
  top_vendedores: { id: string; alias: string; plan: string; ventas: number; compras: number; monto: number }[];
  top_compradores: { id: string; nombre: string; compras: number; prendas: number; monto: number }[];
  top_marcas: { marca: string; ventas: number; monto: number }[];
};
export type Fila = Record<string, any>;
export type Detalle = { total: number; filas: Fila[] };
