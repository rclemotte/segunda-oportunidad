'use server';

import { revalidatePath } from 'next/cache';
import { requerirSesion } from '@/lib/sesion';
import type { CotizacionPedido } from '@/lib/lotes';

export type DatosCompra = { modalidad: string; datos: Record<string, unknown>; envio: string };

export async function cotizarLote(loteId: string, c: DatosCompra): Promise<{ q?: CotizacionPedido; error?: string }> {
  const { supabase } = await requerirSesion(`/mayoristas/lotes/${loteId}`);
  const { data, error } = await supabase.rpc('cotizar_pedido_lote', { p_lote: loteId, p_modalidad: c.modalidad, p_datos: c.datos, p_envio: c.envio });
  if (error) return { error: error.message };
  return { q: data as CotizacionPedido };
}

export async function comprarLote(loteId: string, c: DatosCompra, entrega: Record<string, string>): Promise<{ id?: string; error?: string }> {
  const { supabase } = await requerirSesion(`/mayoristas/lotes/${loteId}`);
  const { data, error } = await supabase.rpc('crear_pedido_lote', {
    p_lote: loteId,
    p_modalidad: c.modalidad,
    p_datos: c.datos,
    p_envio: c.envio,
    p_entrega: entrega,
  });
  revalidatePath('/mayoristas/lotes', 'layout');
  if (error) return { error: error.message };
  return { id: data as string };
}

export async function informarPagoLote(id: string, comprobante: string): Promise<{ error?: string }> {
  const { supabase } = await requerirSesion('/mayoristas/lotes/pedidos');
  const { error } = await supabase.rpc('informar_pago_lote', { p_pedido: id, p_comprobante: comprobante });
  revalidatePath('/mayoristas/lotes', 'layout');
  return { error: error?.message };
}

export async function cancelarPedidoLote(id: string): Promise<{ error?: string }> {
  const { supabase } = await requerirSesion('/mayoristas/lotes/pedidos');
  const { error } = await supabase.rpc('cancelar_pedido_lote', { p_pedido: id, p_motivo: null });
  revalidatePath('/mayoristas/lotes', 'layout');
  return { error: error?.message };
}

export async function confirmarRecepcionLote(id: string, conforme: boolean, nota: string) {
  const { supabase } = await requerirSesion('/mayoristas/lotes/pedidos');
  const { error } = await supabase.rpc('confirmar_recepcion_lote', { p_pedido: id, p_conforme: conforme, p_nota: nota || null });
  revalidatePath('/mayoristas/lotes/pedidos');
  return { error: error?.message };
}
