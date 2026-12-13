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

export async function acreditarPago(campana: string, operacion?: string) {
  const { supabase } = await requerirAdmin();
  const { error } = await supabase.rpc('ads_revisar_pago', { p_campana: campana, p_acreditar: true, p_referencia_banco: operacion ?? '', p_motivo: null, p_mover_fechas: true });
  refrescar();
  return { error: error?.message };
}

/** Si no hay lugar para correr una campaña pagada tarde, se acredita con sus fechas originales. */
export async function acreditarSinMover(campana: string, operacion?: string) {
  const { supabase } = await requerirAdmin();
  const { error } = await supabase.rpc('ads_revisar_pago', { p_campana: campana, p_acreditar: true, p_referencia_banco: operacion ?? '', p_motivo: null, p_mover_fechas: false });
  refrescar();
  return { error: error?.message };
}

export async function rechazarPago(campana: string, motivo?: string) {
  const { supabase } = await requerirAdmin();
  const { error } = await supabase.rpc('ads_revisar_pago', { p_campana: campana, p_acreditar: false, p_referencia_banco: null, p_motivo: motivo ?? '' });
  refrescar();
  return { error: error?.message };
}

export async function suspenderCampana(id: string, culpa: string, motivo?: string) {
  const { supabase } = await requerirAdmin();
  const { error } = await supabase.rpc('ads_suspender', { p_id: id, p_motivo: motivo ?? '', p_culpa_anunciante: culpa === 'si' });
  refrescar();
  return { error: error?.message };
}

export async function pausarAdmin(id: string) {
  const { supabase } = await requerirAdmin();
  const { error } = await supabase.rpc('ads_pausar', { p_id: id });
  refrescar();
  return { error: error?.message };
}

export async function reanudarAdmin(id: string) {
  const { supabase } = await requerirAdmin();
  const { error } = await supabase.rpc('ads_reanudar', { p_id: id });
  refrescar();
  return { error: error?.message };
}

export async function reembolsoPagado(id: string, operacion?: string) {
  const { supabase } = await requerirAdmin();
  const { error } = await supabase.rpc('ads_resolver_reembolso', { p_id: id, p_pagado: true, p_operacion: operacion ?? '' });
  refrescar();
  return { error: error?.message };
}

export async function anularReembolso(id: string) {
  const { supabase } = await requerirAdmin();
  const { error } = await supabase.rpc('ads_resolver_reembolso', { p_id: id, p_pagado: false, p_operacion: null });
  refrescar();
  return { error: error?.message };
}
