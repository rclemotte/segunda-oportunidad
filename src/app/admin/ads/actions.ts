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

/* ---------- Tanda 5 (0067): denuncias, paquetes y aliados financieros ---------- */

export async function descartarDenuncias(campana: string, nota?: string) {
  const { supabase } = await requerirAdmin();
  const { error } = await supabase.rpc('ads_resolver_denuncias', { p_campana: campana, p_aceptar: false, p_nota: nota ?? '' });
  refrescar();
  return { error: error?.message };
}

export async function aceptarDenuncias(campana: string, nota?: string) {
  const { supabase } = await requerirAdmin();
  const { error } = await supabase.rpc('ads_resolver_denuncias', { p_campana: campana, p_aceptar: true, p_nota: nota ?? '' });
  refrescar();
  return { error: error?.message };
}

export async function guardarPaquete(id: string | null, p: Record<string, unknown>) {
  const { supabase } = await requerirAdmin();
  const { error } = await supabase.rpc('ads_guardar_paquete', { p_id: id, p });
  refrescar();
  return { error: error?.message };
}

export async function gestionarSolicitud(id: string, estado: string, nota?: string) {
  const { supabase } = await requerirAdmin();
  const { error } = await supabase.rpc('ads_gestionar_solicitud', { p_id: id, p_estado: estado, p_nota: nota ?? null });
  refrescar();
  return { error: error?.message };
}

export async function autorizarFinanciero(anunciante: string, p: Record<string, unknown>) {
  const { supabase } = await requerirAdmin();
  const { error } = await supabase.rpc('ads_autorizar_financiero', { p_anunciante: anunciante, p });
  refrescar();
  return { error: error?.message };
}

/** Cada cuántos segundos avanza solo el carrusel de la portada (0 = no avanza). */
export async function guardarSegundosPortada(segundos: number) {
  const { supabase } = await requerirAdmin();
  const s = Math.round(Number(segundos));
  if (!(s >= 0 && s <= 30)) return { error: 'Tiene que ser entre 0 y 30 segundos' };
  const { error } = await supabase.from('ajustes').upsert({ clave: 'portada_segundos', valor: s });
  revalidatePath('/');
  return { error: error?.message };
}
