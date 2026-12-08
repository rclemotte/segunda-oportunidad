import type { ItemCarrito } from '@/lib/tipos';

/** Descuento por cantidad de una tienda (0026, 0028): % al llevar 2, 3 o más y 4 o más prendas. Lo pone el vendedor. */
export type Escalones = { pct_2: number; pct_3: number; pct_4?: number };

/** Lee una fila de public.descuentos_cantidad */
export function leerEscalones(d: { pct_2?: unknown; pct_3?: unknown; pct_4?: unknown }): Escalones {
  return { pct_2: Number(d.pct_2) || 0, pct_3: Number(d.pct_3) || 0, pct_4: Number(d.pct_4) || 0 };
}

/** Igual que public.descuento_cantidad_pct */
export function pctPorCantidad(e: Escalones | undefined, cantidad: number) {
  if (!e) return 0;
  if (cantidad >= 4) return Math.max(e.pct_2, e.pct_3, e.pct_4 ?? 0);
  if (cantidad >= 3) return Math.max(e.pct_2, e.pct_3);
  if (cantidad === 2) return e.pct_2;
  return 0;
}

export function tieneDescuento(e: Escalones | undefined) {
  return !!e && (e.pct_2 > 0 || e.pct_3 > 0 || (e.pct_4 ?? 0) > 0);
}

/** "2 prendas −5% · 3 prendas −10% · 4 o más −15%" */
export function textoEscalones(e: Escalones) {
  const p3 = Math.max(e.pct_2, e.pct_3);
  const p4 = Math.max(p3, e.pct_4 ?? 0);
  const partes: string[] = [];
  if (e.pct_2 > 0) partes.push(`2 prendas −${e.pct_2}%`);
  if (p3 > e.pct_2) partes.push(p4 > p3 ? `3 prendas −${p3}%` : `3 o más −${p3}%`);
  if (p4 > p3) partes.push(`4 o más −${p4}%`);
  return partes.join(' · ');
}

/** Lo que falta para el siguiente escalón: "Sumá 1 prenda más de esta tienda y ahorrás 5%" */
export function siguienteEscalon(e: Escalones | undefined, cantidad: number): { faltan: number; pct: number } | null {
  if (!e) return null;
  const actual = pctPorCantidad(e, cantidad);
  for (const n of [2, 3, 4]) {
    if (n > cantidad && pctPorCantidad(e, n) > actual) return { faltan: n - cantidad, pct: pctPorCantidad(e, n) };
  }
  return null;
}

/** Subtotal, descuento y neto por tienda; redondea igual que la base (round). */
export function calcularGrupos(carrito: ItemCarrito[], escalones: Record<string, Escalones>) {
  const m = new Map<string, { vendedor_id: string; bruto: number; cantidad: number }>();
  for (const i of carrito) {
    const g = m.get(i.vendedor_id) ?? { vendedor_id: i.vendedor_id, bruto: 0, cantidad: 0 };
    g.bruto += i.precio_gs;
    g.cantidad += 1;
    m.set(i.vendedor_id, g);
  }
  const grupos = [...m.values()].map((g) => {
    const pct = pctPorCantidad(escalones[g.vendedor_id], g.cantidad);
    const descuento = Math.round((g.bruto * pct) / 100);
    return { ...g, pct, descuento, neto: g.bruto - descuento };
  });
  const bruto = grupos.reduce((s, g) => s + g.bruto, 0);
  const descuento = grupos.reduce((s, g) => s + g.descuento, 0);
  return { grupos, bruto, descuento, neto: bruto - descuento };
}
