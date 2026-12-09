import type { ItemCarrito } from '@/lib/tipos';

/**
 * Descuento progresivo por prenda (0031, sobre el PDF de Ángel y la decisión de Riccardo del 2026-12-09):
 * dentro de una misma tienda, las prendas se ordenan de la más cara a la más barata; la 1ª va a precio normal,
 * la 2ª con pct_2, la 3ª con pct_3 y la 4ª y siguientes con pct_4. Cada vendedor elige sus %.
 * Lo pone el vendedor (el aporte de Pasamanos arranca en 0).
 */
export type Escalones = { pct_2: number; pct_3: number; pct_4?: number };

/** Sugerencia que se muestra al vendedor (la del PDF) */
export const SUGERENCIA = { pct_2: 5, pct_3: 10, pct_4: 15 };

/** Lee una fila de public.descuentos_cantidad */
export function leerEscalones(d: { pct_2?: unknown; pct_3?: unknown; pct_4?: unknown }): Escalones {
  return { pct_2: Number(d.pct_2) || 0, pct_3: Number(d.pct_3) || 0, pct_4: Number(d.pct_4) || 0 };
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
  return { grupos, lineas, bruto, descuento, neto: bruto - descuento };
}
