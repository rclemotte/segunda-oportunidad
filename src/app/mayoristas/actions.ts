'use server';

import { revalidatePath } from 'next/cache';
import { crearClienteServidor } from '@/lib/supabase/server';
import { avisarAdmins } from '@/lib/avisos';
import { textoTalle } from '@/lib/catalogo';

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
  const { data: prod } = await supabase.from('productos_mayoristas').select('titulo').eq('id', d.productoId).maybeSingle();
  await avisarAdmins({
    asunto: `Pedido mayorista nuevo: ${prod?.titulo ?? 'producto'}`,
    titulo: 'Entró un pedido mayorista',
    lineas: [['Producto', prod?.titulo ?? '—'], ['Cantidad', `${Math.round(d.cantidad)}${d.talle ? ` · ${textoTalle(d.talle)}` : ''}`], ['Entrega', `${d.ciudad}, ${d.departamento}`], 'Confirmalo con el proveedor y coordiná la entrega.'],
    boton: { texto: 'Ir a pedidos mayoristas', ruta: '/admin/mayoristas/pedidos' },
  });
  return { id: data as string };
}

export async function cancelarPedidoMayorista(id: string) {
  const supabase = crearClienteServidor();
  const { error } = await supabase.rpc('cancelar_pedido_mayorista', { p_pedido: id });
  revalidatePath('/mayoristas', 'layout');
  revalidatePath('/admin/mayoristas', 'layout');
  return { error: error?.message };
}
