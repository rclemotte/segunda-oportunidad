import type { ItemCarrito } from '@/lib/tipos';

/**
 * Descuento progresivo por prenda (0031, sobre el PDF de Ángel y la decisión de Riccardo del 2026-12-09):
 * dentro de una misma tienda, las prendas se ordenan de la más cara a la más barata; la 1ª va a precio normal,
 * la 2ª con pct_2, la 3ª con pct_3 y la 4ª y siguientes con pct_4. Cada vendedor elige sus %.
 * Lo pone el vendedor (el aporte de Pasamanos arranca en 0).
 */
export type Escalones = {
  pct_2: number;
  pct_3: number;
  pct_4?: number;
  /** Pasamanos Multiplica (0033): monto mínimo de las prendas participantes (precios vigentes, sin envío) */
  minimo_gs?: number;
  /** Se suma al descuento individual de la prenda (si no, las prendas con descuento propio no participan) */
  acumula?: boolean;
  /** Fin de la promoción, si tiene */
  hasta?: string | null;
  /** Lo que suma Pasamanos por escalón (0034), si la tienda califica y hay presupuesto */
  pm?: { pct_2: number; pct_3: number; pct_4: number; minimo_gs: number };
};

/** Escalones con el aporte de Pasamanos sumado (para mostrar "hasta X%") */
export function conAporte(e: Escalones | undefined): Escalones | undefined {
  if (!e?.pm) return e;
  return { ...e, pct_2: e.pct_2 + e.pm.pct_2, pct_3: e.pct_3 + e.pm.pct_3, pct_4: (e.pct_4 ?? 0) + e.pm.pct_4 };
}

/** Configuraciones listas para el vendedor (Pasamanos Multiplica) */
export const PRESETS = [
  { nombre: 'Suave', pct_2: 5, pct_3: 10, pct_4: 15 },
  { nombre: 'Recomendada', pct_2: 10, pct_3: 15, pct_4: 20 },
  { nombre: 'Liquidación', pct_2: 15, pct_3: 25, pct_4: 35 },
] as const;

/** Tope por escalón (0033) */
export const TOPE_ESCALON = 50;

/** Sugerencia que se muestra al vendedor (la del PDF) */
export const SUGERENCIA = { pct_2: 5, pct_3: 10, pct_4: 15 };

/** Lee una fila de public.descuentos_cantidad */
export function leerEscalones(d: { pct_2?: unknown; pct_3?: unknown; pct_4?: unknown; minimo_gs?: unknown; acumula?: unknown; hasta?: unknown }): Escalones {
  return {
    pct_2: Number(d.pct_2) || 0,
    pct_3: Number(d.pct_3) || 0,
    pct_4: Number(d.pct_4) || 0,
    minimo_gs: Number(d.minimo_gs) || 0,
    acumula: d.acumula !== false,
    hasta: typeof d.hasta === 'string' ? d.hasta : null,
  };
}

/** % de la prenda en la posición `pos` (1 = la más cara). Igual que public.descuento_posicion_pct */
export function pctPosicion(e: Escalones | undefined, pos: number) {
  if (!e || pos <= 1) return 0;
  if (pos === 2) return e.pct_2;
  if (pos === 3) return e.pct_3;
  return e.pct_4 ?? 0;
}

export function tieneDescuento(e: Escalones | undefined) {
  return !!e && (e.pct_2 > 0 || e.pct_3 > 0 || (e.pct_4 ?? 0) > 0);
}

/** "2ª prenda −5% · 3ª −10% · 4ª y siguientes −15%" */
export function textoEscalones(e: Escalones) {
  const partes: string[] = [];
  if (e.pct_2 > 0) partes.push(`2ª prenda −${e.pct_2}%`);
  if (e.pct_3 > 0) partes.push(`${partes.length ? '3ª' : '3ª prenda'} −${e.pct_3}%`);
  if ((e.pct_4 ?? 0) > 0) partes.push(`${partes.length ? '4ª y siguientes' : '4ª prenda y siguientes'} −${e.pct_4}%`);
  return partes.join(' · ');
}

/** Qué gana el comprador si suma otra prenda: la próxima posición con descuento. */
export function siguienteEscalon(e: Escalones | undefined, cantidad: number): { faltan: number; pct: number; posicion: number } | null {
  if (!e) return null;
  for (let pos = cantidad + 1; pos <= Math.max(4, cantidad + 1); pos++) {
    const pct = pctPosicion(e, pos);
    if (pct > 0) return { faltan: pos - cantidad, pct, posicion: pos };
  }
  return null;
}

/** Orden de las prendas de una tienda para el descuento: precio de mayor a menor, empate por id (igual que la base). */
export function ordenarParaDescuento<T extends { id: string; precio_gs: number }>(items: T[]): T[] {
  return [...items].sort((a, b) => b.precio_gs - a.precio_gs || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

export type Linea = { pct: number; descuento: number; final: number; posicion: number };

/** Subtotal, descuento y neto por tienda, y el descuento de cada prenda; redondea igual que la base (round). */
export function calcularGrupos(carrito: ItemCarrito[], escalones: Record<string, Escalones>) {
  const porTienda = new Map<string, ItemCarrito[]>();
  for (const i of carrito) porTienda.set(i.vendedor_id, [...(porTienda.get(i.vendedor_id) ?? []), i]);
  const lineas: Record<string, Linea> = {};
  const grupos = [...porTienda.entries()].map(([vendedor_id, items]) => {
    const e = escalones[vendedor_id];
    let bruto = 0;
    let descuento = 0;
    ordenarParaDescuento(items).forEach((i, k) => {
      const pct = pctPosicion(e, k + 1);
      const d = Math.round((i.precio_gs * pct) / 100);
      lineas[i.id] = { pct, descuento: d, final: i.precio_gs - d, posicion: k + 1 };
      bruto += i.precio_gs;
      descuento += d;
    });
    const pct = bruto ? Math.round((descuento / bruto) * 1000) / 10 : 0; // % efectivo sobre la tienda, para mostrar
    return { vendedor_id, bruto, cantidad: items.length, descuento, neto: bruto - descuento, pct };
  });
  const bruto = grupos.reduce((s, g) => s + g.bruto, 0);
  const descuento = grupos.reduce((s, g) => s + g.descuento, 0);
  return { grupos, lineas, bruto, descuento, aporte: 0, neto: bruto - descuento };
}

/** Una línea de public.cotizar_carrito (0033): el cálculo de la base, igual al de crear_compra */
export type LineaCotizada = {
  prenda_id: string;
  vendedor_id: string;
  precio: number;
  pct: number;
  descuento: number;
  participa: boolean;
  posicion: number | null;
  minimo_gs: number;
  base_minimo_gs: number;
  /** Aporte de Pasamanos (0034): % y monto de la prenda, por qué no aporta ('ok', 'minimo', 'presupuesto'…) y su mínimo */
  pm_pct?: number;
  pm_gs?: number;
  pm_motivo?: string;
  pm_minimo_gs?: number | null;
  /** Descuento por monto mínimo de la tienda (0035): % y monto de la prenda, y la suma que cuenta para el tramo */
  monto_pct?: number;
  monto_gs?: number;
  monto_base_gs?: number;
  /** Beneficio para socios de Pasamanos Club que pone la tienda (0036) */
  club_pct?: number;
  club_gs?: number;
};

export type GrupoCotizado = {
  vendedor_id: string;
  bruto: number;
  descuento: number;
  neto: number;
  /** Prendas que participan de Multiplica */
  cantidad: number;
  minimo: number;
  /** Suma de las participantes, para el mínimo */
  base: number;
  /** Cuánto falta para el mínimo (0 si ya llegó o no hay mínimo) */
  faltaMinimo: number;
  /** Descuento que pone la tienda y el que suma Pasamanos (descuento = los dos) */
  descuentoTienda: number;
  aporte: number;
  /** Cuánto falta para que Pasamanos sume su descuento (0 si ya llegó o no aplica) */
  faltaAporte: number;
  /** Descuento por monto mínimo (0035, ya incluido en descuentoTienda), su % y la suma que cuenta para el tramo */
  monto: number;
  montoPct: number;
  montoBase: number;
  /** Beneficio de socios del Club (0036, ya incluido en descuentoTienda) */
  club: number;
  clubPct: number;
};

/** Agrupa la cotización de la base por tienda. Devuelve también el precio vigente de cada prenda. */
export function resumirCotizacion(filas: LineaCotizada[]) {
  const lineas: Record<string, Linea & { precio: number; tienda?: number; pasamanos?: number; montoPct?: number; progresivoPct?: number; clubPct?: number }> = {};
  const porTienda = new Map<string, GrupoCotizado>();
  for (const f of filas) {
    const precio = Number(f.precio) || 0;
    const dm = Number(f.monto_gs) || 0;
    const dc = Number(f.club_gs) || 0;
    const dv = (Number(f.descuento) || 0) + dm + dc;
    const dp = Number(f.pm_gs) || 0;
    const descuento = dv + dp;
    const pct = precio ? Math.round((descuento / precio) * 1000) / 10 : 0;
    lineas[f.prenda_id] = { pct, descuento, final: precio - descuento, posicion: f.posicion ?? 0, precio, tienda: dv, pasamanos: dp,
      montoPct: dm ? Number(f.monto_pct) || 0 : 0, progresivoPct: Number(f.pct) || 0, clubPct: dc ? Number(f.club_pct) || 0 : 0 };
    const g = porTienda.get(f.vendedor_id) ?? {
      vendedor_id: f.vendedor_id,
      bruto: 0,
      descuento: 0,
      neto: 0,
      cantidad: 0,
      minimo: Number(f.minimo_gs) || 0,
      base: Number(f.base_minimo_gs) || 0,
      faltaMinimo: 0,
      descuentoTienda: 0,
      aporte: 0,
      faltaAporte: f.pm_minimo_gs ? Math.max(0, Number(f.pm_minimo_gs) - (Number(f.base_minimo_gs) || 0)) : 0,
      monto: 0,
      montoPct: 0,
      montoBase: Number(f.monto_base_gs) || 0,
      club: 0,
      clubPct: 0,
    };
    g.bruto += precio;
    g.descuento += descuento;
    g.descuentoTienda += dv;
    g.aporte += dp;
    g.monto += dm;
    if (dm) g.montoPct = Number(f.monto_pct) || 0;
    g.club += dc;
    if (dc) g.clubPct = Number(f.club_pct) || 0;
    g.neto = g.bruto - g.descuento;
    if (f.participa) g.cantidad += 1;
    g.faltaMinimo = Math.max(0, g.minimo - g.base);
    porTienda.set(f.vendedor_id, g);
  }
  const grupos = [...porTienda.values()];
  const bruto = grupos.reduce((s, g) => s + g.bruto, 0);
  const descuento = grupos.reduce((s, g) => s + g.descuento, 0);
  const aporte = grupos.reduce((s, g) => s + g.aporte, 0);
  return { grupos, lineas, bruto, descuento, aporte, neto: bruto - descuento };
}

/** Descuento por monto mínimo de una tienda (0035, spec §13): hasta 3 tramos, lo paga el vendedor */
export type TramosMonto = {
  acumula: boolean;
  tramos: { desde: number; pct: number }[];
};

/** Lee una fila de public.monto_tiendas */
export function leerTramos(d: Record<string, unknown>): TramosMonto {
  const tramos = [1, 2, 3]
    .map((k) => ({ desde: Number(d[`desde_${k}`]) || 0, pct: Number(d[`pct_${k}`]) || 0 }))
    .filter((t) => t.pct > 0 && t.desde > 0)
    .sort((a, b) => a.desde - b.desde);
  return { acumula: d.acumula === true, tramos };
}

/** "5% OFF desde Gs. 150.000 · 10% desde Gs. 300.000" */
export function textoTramos(t: TramosMonto | undefined, gs: (n: number) => string) {
  return (t?.tramos ?? []).map((x, k) => `${x.pct}%${k === 0 ? ' OFF' : ''} desde ${gs(x.desde)}`).join(' · ');
}

/** El próximo tramo que todavía no alcanzó (null si ya está en el último o no hay) */
export function siguienteTramo(t: TramosMonto | undefined, base: number) {
  const x = (t?.tramos ?? []).find((tr) => tr.desde > base);
  return x ? { faltan: x.desde - base, pct: x.pct, desde: x.desde } : null;
}
