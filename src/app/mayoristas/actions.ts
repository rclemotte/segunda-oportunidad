'use server';

import { revalidatePath } from 'next/cache';
import { crearClienteServidor } from '@/lib/supabase/server';

export type DatosPedido = {
  productoId: string;
  talle: string;
  cantidad: number;
  precioVentaGs: number;
  clienteNombre: string;
  clienteTelefono: string;
  direccion: string;
  ciudad: string;
  departamento: string;
  notas: string;
};

export async function crearPedidoMayorista(d: DatosPedido): Promise<{ id?: string; error?: string }> {
  const supabase = crearClienteServidor();
  const { data, error } = await supabase.rpc('crear_pedido_mayorista', {
    p_producto: d.productoId,
    p_talle: d.talle,
    p_cantidad: Math.round(d.cantidad),
    p_precio_venta_gs: Math.round(d.precioVentaGs),
    p_cliente_nombre: d.clienteNombre,
    p_cliente_telefono: d.clienteTelefono,
    p_direccion: d.direccion,
    p_ciudad: d.ciudad,
    p_departamento: d.departamento,
    p_notas: d.notas,
  });
  revalidatePath('/mayoristas', 'layout');
  revalidatePath('/admin/mayoristas', 'layout');
  if (error) return { error: error.message };
  return { id: data as string };
}

export async function cancelarPedidoMayorista(id: string) {
  const supabase = crearClienteServidor();
  const { error } = await supabase.rpc('cancelar_pedido_mayorista', { p_pedido: id });
  revalidatePath('/mayoristas', 'layout');
  revalidatePath('/admin/mayoristas', 'layout');
  return { error: error?.message };
}
