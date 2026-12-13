'use server';

import { revalidatePath } from 'next/cache';
import { requerirAdmin } from '@/lib/sesion';

function refrescar() {
  revalidatePath('/admin/ads', 'layout');
  revalidatePath('/anunciar', 'layout');
}

export async function revisarAnunciante(id: string, estado: string, motivo?: string) {
  const { supabase } = await requerirAdmin();
  const { error } = await supabase.rpc('ads_revisar_anunciante', { p_id: id, p_estado: estado, p_motivo: motivo ?? null });
  refrescar();
  return { error: error?.message };
}

export async function aprobarCampana(id: string) {
  const { supabase } = await requerirAdmin();
  const { error } = await supabase.rpc('ads_revisar_campana', { p_id: id, p_aprobar: true, p_motivo: null });
  refrescar();
  return { error: error?.message };
}

export async function rechazarCampana(id: string, motivo?: string) {
  const { supabase } = await requerirAdmin();
  const { error } = await supabase.rpc('ads_revisar_campana', { p_id: id, p_aprobar: false, p_motivo: motivo ?? '' });
  refrescar();
  return { error: error?.message };
}

export async function cancelarCampanaAdmin(id: string) {
  const { supabase } = await requerirAdmin();
  const { error } = await supabase.rpc('ads_cancelar_campana', { p_id: id });
  refrescar();
  return { error: error?.message };
}

export async function guardarEspacio(p: Record<string, unknown>) {
  const { supabase } = await requerirAdmin();
  const { error } = await supabase.rpc('ads_guardar_espacio', { p });
  refrescar();
  return { error: error?.message };
}

export async function guardarParametros(p: Record<string, number>) {
  const { supabase } = await requerirAdmin();
  const { error } = await supabase.rpc('ads_guardar_parametros', { p });
  refrescar();
  return { error: error?.message };
}
