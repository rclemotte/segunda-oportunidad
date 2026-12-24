import { nombreCategoria, nombreTipo } from '@/lib/catalogo';

/** Situación que ve el vendedor de cada publicación (la activa se abre en publicada, por vencer y vencida). */
export type Situacion = 'publicada' | 'por-vencer' | 'vencida' | 'pausada' | 'revision' | 'reservada' | 'vendida' | 'agotada';

/** Una publicación lista para mostrar. Los textos con fechas se arman en el servidor (hora de Paraguay). */
export type MiPrenda = {
  id: string;
  titulo: string;
  precio_gs: number;
  talle: string;
  color: string;
  marca: string;
  categoria: string;
  tipo: string;
  sku: string;
  stock: number;
  foto: string | null;
  estado: string;
  situacion: Situacion;
  destacada: boolean;
  publicadaEn: string;
  /** "Republicada hoy · 13:45" */
  republicacion: string;
  /** Horas que faltan para poder republicarla (0 = ya se puede) */
  esperaHoras: number;
  /** null: no vence (por el plan o porque no está activa) */
  vence: { texto: string; en: number } | null;
  /** null: todavía no se pueden leer las visitas (falta 0103) */
  visitas: number | null;
  /** null: todavía no se pueden leer los favoritos (falta 0104) */
  favoritos: number | null;
  ofertas: number;
  ofertasPendientes: number;
  /** Pocas visitas en la última semana y ya se puede republicar */
  pocaVisibilidad: boolean;
};

export type PrendaRechazada = { id: string; titulo: string; foto: string | null; motivo: string };

// Poca visibilidad: lleva al menos estos días sin republicarse y en 7 días tuvo esta cantidad de visitas o menos
const DIAS_SIN_REPUBLICAR = 4;
const VISITAS_POCAS = 5;

export function tienePocaVisibilidad(p: { estado: string; situacion: Situacion; publicadaEn: string }, visitasSemana: number | null) {
  return (
    visitasSemana !== null &&
    visitasSemana <= VISITAS_POCAS &&
    p.estado === 'activa' &&
    (p.situacion === 'publicada' || p.situacion === 'por-vencer') &&
    Date.now() - new Date(p.publicadaEn).getTime() >= DIAS_SIN_REPUBLICAR * 86400000
  );
}

// `fijo`: se muestra siempre; el resto, solo si hay alguna
export const FILTROS = [
  { id: 'todas', nombre: 'Todas', fijo: true, situaciones: null },
  { id: 'publicadas', nombre: 'Publicadas', fijo: true, situaciones: ['publicada', 'por-vencer'] },
  { id: 'por-vencer', nombre: 'Por vencer', fijo: true, situaciones: ['por-vencer'] },
  { id: 'vencidas', nombre: 'Vencidas', fijo: true, situaciones: ['vencida'] },
  { id: 'pausadas', nombre: 'Pausadas', fijo: true, situaciones: ['pausada'] },
  { id: 'pocas-visitas', nombre: 'Pocas visitas', fijo: false, situaciones: null },
  { id: 'revision', nombre: 'En revisión', fijo: false, situaciones: ['revision'] },
  { id: 'reservadas', nombre: 'Reservadas', fijo: false, situaciones: ['reservada'] },
  { id: 'vendidas', nombre: 'Vendidas', fijo: false, situaciones: ['vendida', 'agotada'] },
] as const satisfies readonly { id: string; nombre: string; fijo: boolean; situaciones: readonly Situacion[] | null }[];

export type FiltroId = (typeof FILTROS)[number]['id'];

export function pasaFiltro(p: MiPrenda, id: FiltroId) {
  if (id === 'pocas-visitas') return p.pocaVisibilidad;
  const s = FILTROS.find((f) => f.id === id)?.situaciones as readonly Situacion[] | null | undefined;
  return !s || s.includes(p.situacion);
}

export const ORDENES = [
  { id: 'recientes', nombre: 'Más recientes' },
  { id: 'antiguas', nombre: 'Más antiguas' },
  { id: 'vencimiento', nombre: 'Vencen primero' },
  { id: 'mas-visitas', nombre: 'Más visitas' },
  { id: 'menos-visitas', nombre: 'Menos visitas' },
  { id: 'precio-menor', nombre: 'Menor precio' },
  { id: 'precio-mayor', nombre: 'Mayor precio' },
] as const;

export type OrdenId = (typeof ORDENES)[number]['id'];

export function ordenar(lista: MiPrenda[], orden: OrdenId) {
  const recientes = (a: MiPrenda, b: MiPrenda) => b.publicadaEn.localeCompare(a.publicadaEn);
  const comparar: Record<OrdenId, (a: MiPrenda, b: MiPrenda) => number> = {
    recientes,
    antiguas: (a, b) => -recientes(a, b),
    // Las que no vencen van al final
    vencimiento: (a, b) => (a.vence?.en ?? Number.MAX_SAFE_INTEGER) - (b.vence?.en ?? Number.MAX_SAFE_INTEGER),
    'mas-visitas': (a, b) => (b.visitas ?? 0) - (a.visitas ?? 0),
    'menos-visitas': (a, b) => (a.visitas ?? 0) - (b.visitas ?? 0),
    'precio-menor': (a, b) => a.precio_gs - b.precio_gs,
    'precio-mayor': (a, b) => b.precio_gs - a.precio_gs,
  };
  return [...lista].sort((a, b) => comparar[orden](a, b) || recientes(a, b));
}

const normalizar = (t: string) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const UUID = /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/;

/** Busca por nombre, código (SKU), marca, categoría, tipo, talle o color. También acepta el link de la publicación. */
export function buscar(lista: MiPrenda[], consulta: string) {
  const q = normalizar(consulta.trim());
  if (!q) return lista;
  const id = q.match(UUID)?.[0];
  if (id) return lista.filter((p) => p.id === id);
  const partes = q.split(/\s+/);
  return lista.filter((p) => {
    const texto = normalizar([p.titulo, p.sku, p.marca, nombreCategoria(p.categoria), nombreTipo(p.tipo), p.talle, p.color].join(' '));
    const palabras = texto.split(/\s+/);
    // Con una o dos letras ("M", "42") se compara el comienzo de cada palabra: si no, coincide casi todo
    return partes.every((x) => (x.length > 2 ? texto.includes(x) : palabras.some((w) => w.startsWith(x))));
  });
}

/** Republicar y pausar varias a la vez: solo valen para las publicadas (las pausadas siguen pausadas) */
export const sePuedeRepublicar = (p: MiPrenda) => p.estado === 'activa' && p.stock > 0 && p.esperaHoras === 0;
export const sePuedePausar = (p: MiPrenda) => p.estado === 'activa';
/** Las reservadas y vendidas no se tocan */
export const seAdministra = (p: MiPrenda) => p.estado === 'activa' || p.estado === 'pausada';
