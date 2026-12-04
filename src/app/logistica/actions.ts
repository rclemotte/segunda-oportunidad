'use server';

import { revalidatePath } from 'next/cache';
import { crearClienteServidor } from '@/lib/supabase/server';

async function rpc(fn: string, args: Record<string, unknown>) {
  const supabase = crearClienteServidor();
  const { error } = await supabase.rpc(fn, args);
  revalidatePath('/logistica');
  revalidatePath('/admin', 'layout');
  return { error: error?.message };
}

export async function horarioVendedor(pedidoId: string, horario: string) {
  return rpc('confirmar_horario_vendedor', { p_pedido: pedidoId, p_horario: horario });
}

export async function horarioComprador(pedidoId: string, horario: string) {
  return rpc('confirmar_horario_comprador', { p_pedido: pedidoId, p_horario: horario });
}

export async function envioGenerado(pedidoId: string, guia: string, costoGs: number | null) {
  return rpc('generar_envio', { p_pedido: pedidoId, p_guia: guia, p_costo_gs: costoGs });
}

export async function aprobarEntrega(pedidoId: string) {
  return rpc('confirmar_entrega', { p_pedido: pedidoId });
}

export async function guardarNota(pedidoId: string, nota: string) {
  return rpc('anotar_pedido', { p_pedido: pedidoId, p_nota: nota });
}

/** Etapa de la guía de Multienvíos (admitida, en tránsito, en sucursal de destino, entregada) */
export async function etapaGuia(pedidoId: string, etapa: string) {
  return rpc('actualizar_guia', { p_pedido: pedidoId, p_estado: etapa });
}
