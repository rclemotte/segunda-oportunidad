'use server';

import { revalidatePath } from 'next/cache';
import { crearClienteServidor } from '@/lib/supabase/server';

export type DatosInventario = { sku: string; codigo: string; costo: number; precio: number; minimo: number | null };

/** Datos de inventario de un producto. El stock se cambia aparte (cambiarStock) y queda en el historial. */
export async function guardarInventario(id: string, d: DatosInventario): Promise<{ error?: string }> {
  const supabase = crearClienteServidor();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: 'Tu sesión expiró.' };
  if (!(d.precio >= 5000)) return { error: 'El precio mínimo es Gs. 5.000.' };
  const { data: p } = await supabase.from('prendas').select('precio_gs, precio_lista_gs').eq('id', id).eq('vendedor_id', user.id).maybeSingle();
  if (!p) return { error: 'Producto no encontrado' };
  const codigo = d.codigo.trim().slice(0, 40);
  if (codigo) {
    const { data: otro } = await supabase.from('inventario').select('prenda_id').eq('vendedor_id', user.id).eq('codigo_barras', codigo).neq('prenda_id', id).limit(1);
    if (otro?.length) return { error: 'Ese código de barras ya lo tiene otro producto.' };
  }
  const { error } = await supabase.from('inventario').upsert({
    prenda_id: id,
    vendedor_id: user.id,
    sku: d.sku.trim().slice(0, 40),
    codigo_barras: codigo,
    costo_gs: d.costo ? Math.round(d.costo) : null,
    stock_minimo: d.minimo === null ? null : Math.max(0, Math.min(9999, Math.round(d.minimo))),
    actualizado_en: new Date().toISOString(),
  });
  if (error) return { error: error.message };
  // Con descuento activo, la base recalcula precio_gs desde el precio de lista (0033)
  const precio = Math.round(d.precio);
  if (precio !== (p.precio_lista_gs ?? p.precio_gs)) {
    const r = await supabase.from('prendas').update({ precio_gs: precio, precio_lista_gs: precio }).eq('id', id).eq('vendedor_id', user.id);
    if (r.error) return { error: r.error.message };
  }
  revalidatePath('/vender', 'layout');
  revalidatePath('/');
  return {};
}
