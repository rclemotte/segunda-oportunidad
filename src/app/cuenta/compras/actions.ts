'use server';

import { revalidatePath } from 'next/cache';
import { crearClienteServidor } from '@/lib/supabase/server';

export async function responderEntrega(pedidoId: string, respuesta: 'recibido' | 'revisar' | 'no_recibido' | 'problema', nota: string) {
  const supabase = crearClienteServidor();
  const { error } = await supabase.rpc('responder_entrega', { p_pedido: pedidoId, p_respuesta: respuesta, p_nota: nota || null });
  revalidatePath('/cuenta', 'layout');
  return { error: error?.message };
}

export async function marcarAvisosLeidos() {
  const supabase = crearClienteServidor();
  await supabase.rpc('marcar_avisos_leidos');
  revalidatePath('/', 'layout');
}
