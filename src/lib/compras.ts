import type { SupabaseClient } from '@supabase/supabase-js';
import { redirect } from 'next/navigation';
import { requerirSesion } from './sesion';
import { planDelVendedor } from './planes';

export type Proveedor = { id: string; nombre: string; telefono: string; ruc: string; notas: string };
export type Compra = {
  id: string;
  numero: number;
  fecha: string;
  total_gs: number;
  pagado_gs: number;
  vence_el: string | null;
  anulada_en: string | null;
  proveedores_tienda: { nombre: string; telefono: string } | null;
  compras_mercaderia_items: { titulo: string; cantidad: number }[];
};
export const CAMPOS_COMPRA = 'id, numero, fecha, total_gs, pagado_gs, vence_el, anulada_en, proveedores_tienda(nombre, telefono), compras_mercaderia_items(titulo, cantidad)';

export const debeCompra = (c: { total_gs: number; pagado_gs: number; anulada_en: string | null }) => (c.anulada_en ? 0 : c.total_gs - c.pagado_gs);

/** "2× Remera, Jean y 3 más" */
export function resumenItems(items: { titulo: string; cantidad: number }[]) {
  const porTitulo = new Map<string, number>();
  for (const i of items) porTitulo.set(i.titulo, (porTitulo.get(i.titulo) ?? 0) + i.cantidad);
  const partes = Array.from(porTitulo, ([t, n]) => (n > 1 ? `${n}× ${t}` : t));
  return partes.length > 2 ? `${partes.slice(0, 2).join(', ')} y ${partes.length - 2} más` : partes.join(', ');
}

export const unidades = (items: { cantidad: number }[]) => items.reduce((s, i) => s + i.cantidad, 0);

/** Sesión del vendedor con punto de venta; `incluido` falso si su plan no lo tiene */
export async function sesionCompras(ruta: string) {
  const { supabase, user } = await requerirSesion(ruta);
  const { data: vendedor } = await supabase.from('vendedores').select('alias, plan, plan_vence_en').eq('perfil_id', user.id).maybeSingle();
  if (!vendedor) redirect('/vender');
  const { plan } = await planDelVendedor(supabase, vendedor);
  return { supabase: supabase as SupabaseClient, user, vendedor, incluido: plan.punto_venta };
}
