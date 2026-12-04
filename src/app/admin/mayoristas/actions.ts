'use server';

import { revalidatePath } from 'next/cache';
import { requerirAdmin, requerirLogistica } from '@/lib/sesion';

export type DatosProducto = {
  id?: string;
  titulo: string;
  descripcion: string;
  categoria: string;
  talles: string[];
  fotos: string[];
  precioMayoristaGs: number;
  precioSugeridoGs: number;
  stock: number;
  activo: boolean;
  proveedorId: string | null;
  costoProveedorGs: number | null;
};

function refrescar() {
  revalidatePath('/admin/mayoristas', 'layout');
  revalidatePath('/mayoristas', 'layout');
}

export async function guardarProductoMayorista(d: DatosProducto): Promise<{ id?: string; error?: string }> {
  const { supabase } = await requerirAdmin();
  const fila = {
    titulo: d.titulo.trim(),
    descripcion: d.descripcion.trim(),
    categoria: d.categoria,
    talles: d.talles.map((t) => t.trim()).filter(Boolean),
    fotos: d.fotos,
    precio_mayorista_gs: Math.round(d.precioMayoristaGs),
    precio_sugerido_gs: Math.round(d.precioSugeridoGs),
    stock: Math.max(0, Math.round(d.stock)),
    activo: d.activo,
  };
  const r = d.id
    ? await supabase.from('productos_mayoristas').update(fila).eq('id', d.id).select('id').single()
    : await supabase.from('productos_mayoristas').insert(fila).select('id').single();
  if (r.error) return { error: r.error.message };
  const id = r.data.id as string;
  const c = await supabase
    .from('productos_mayoristas_costos')
    .upsert({ producto_id: id, proveedor_id: d.proveedorId || null, costo_proveedor_gs: d.costoProveedorGs });
  refrescar();
  if (c.error) return { id, error: 'Se guardó el producto, pero no el costo: ' + c.error.message };
  return { id };
}

export async function alternarProductoMayorista(id: string, activo: string) {
  const { supabase } = await requerirAdmin();
  const { error } = await supabase.from('productos_mayoristas').update({ activo: activo === 'si' }).eq('id', id);
  refrescar();
  return { error: error?.message };
}

export async function guardarProveedor(form: FormData) {
  const { supabase } = await requerirAdmin();
  const nombre = String(form.get('nombre') ?? '').trim();
  if (!nombre) return;
  await supabase.from('proveedores').insert({
    nombre,
    contacto: String(form.get('contacto') ?? '').trim(),
    consignacion: form.get('consignacion') === 'on',
  });
  refrescar();
}

export async function guardarEnvioMayorista(form: FormData) {
  const { supabase } = await requerirAdmin();
  const valor = Math.max(0, Math.round(Number(String(form.get('envio') ?? '').replace(/\D/g, '')) || 0));
  await supabase.from('ajustes').upsert({ clave: 'mayoristas_envio_gs', valor });
  refrescar();
}

export async function avanzarPedidoMayorista(id: string, estado: string, motivo?: string) {
  const { supabase } = await requerirLogistica();
  const { error } = await supabase.rpc('avanzar_pedido_mayorista', { p_pedido: id, p_estado: estado, p_motivo: motivo ?? null });
  refrescar();
  return { error: error?.message };
}
