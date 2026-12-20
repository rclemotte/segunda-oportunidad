'use server';

import { revalidatePath } from 'next/cache';
import { crearClienteServidor } from '@/lib/supabase/server';

async function rpc(fn: string, args: Record<string, unknown>) {
  const { error } = await crearClienteServidor().rpc(fn, args);
  revalidatePath('/admin/mensajes', 'layout');
  return { error: error?.message };
}

export async function bloquearChat(perfilId: string, motivo: string) {
  return rpc('admin_chat_bloquear', { p_perfil: perfilId, p_motivo: motivo });
}

export async function desbloquearChat(perfilId: string) {
  return rpc('admin_chat_desbloquear', { p_perfil: perfilId });
}

export async function resolverReporte(id: string) {
  return rpc('admin_chat_resolver_reporte', { p_reporte: Number(id) });
}
