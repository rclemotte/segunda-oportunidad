import type { Prenda } from '@/lib/tipos';

/**
 * Precio que ve el comprador con la campaña de la tienda (0036, igual que public.precio_para_comprador):
 * oferta flash o liquidación sobre el precio vigente. `antes` es el precio a tachar.
 */
export function precioConCampana(p: Pick<Prenda, 'precio_gs' | 'precio_lista_gs' | 'descuento_pct' | 'campana_pct' | 'campana_tipo' | 'campana_hasta'>) {
  const pct = Number(p.campana_pct) || 0;
  const propio = (p.descuento_pct ?? 0) > 0 && !!p.precio_lista_gs;
  if (!pct) return { precio: p.precio_gs, antes: propio ? p.precio_lista_gs! : null, pct: propio ? p.descuento_pct! : 0, tipo: null, hasta: null };
  const precio = Math.round((p.precio_gs * (100 - pct)) / 100);
  const antes = propio ? p.precio_lista_gs! : p.precio_gs;
  return { precio, antes, pct: Math.round((1 - precio / antes) * 100), tipo: p.campana_tipo ?? null, hasta: p.campana_hasta ?? null };
}

export const NOMBRE_CAMPANA: Record<string, string> = { flash: 'Oferta flash', liquidacion: 'Liquidación' };
