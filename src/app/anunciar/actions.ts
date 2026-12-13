'use server';

import { createHash } from 'crypto';
import { headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { requerirSesion } from '@/lib/sesion';
import { ADS_CONDICIONES } from '@/legal/ads';
import type { Cotizacion } from '@/lib/ads';

type R = { error?: string; id?: string; estado?: string };

function refrescar() {
  revalidatePath('/anunciar', 'layout');
  revalidatePath('/admin/ads', 'layout');
}

async function aceptar(supabase: Awaited<ReturnType<typeof requerirSesion>>['supabase']) {
  const h = headers();
  const ip = (h.get('x-forwarded-for') ?? '').split(',')[0].trim() || h.get('x-real-ip') || '';
  const { error } = await supabase.rpc('ads_aceptar', {
    p_version: ADS_CONDICIONES.version,
    p_hash: createHash('sha256').update(ADS_CONDICIONES.texto, 'utf8').digest('hex'),
    p_ip: ip,
    p_user_agent: (h.get('user-agent') ?? '').slice(0, 400),
  });
  return error?.message;
}

export async function guardarAnunciante(datos: Record<string, unknown>, acepta: boolean): Promise<R> {
  const { supabase } = await requerirSesion('/anunciar');
  if (!acepta) return { error: 'Tenés que aceptar las condiciones de Pasamanos Ads' };
  const { data, error } = await supabase.rpc('ads_solicitar_anunciante', { p: datos });
  if (error) return { error: error.message };
  const e = await aceptar(supabase);
  refrescar();
  if (e) return { error: e };
  return { id: data as string };
}

export async function cotizar(datos: Record<string, unknown>): Promise<{ error?: string; q?: Cotizacion }> {
  const { supabase } = await requerirSesion('/anunciar');
  const { data, error } = await supabase.rpc('ads_cotizar', { p: datos });
  if (error) return { error: error.message };
  return { q: data as Cotizacion };
}

export async function guardarCampana(datos: Record<string, unknown>): Promise<R> {
  const { supabase } = await requerirSesion('/anunciar');
  const { data, error } = await supabase.rpc('ads_guardar_campana', { p: datos });
  refrescar();
  if (error) return { error: error.message };
  return { id: data as string };
}

/** Guarda y envía en un paso: acepta la versión vigente de las condiciones y reserva el lugar. */
export async function enviarCampana(datos: Record<string, unknown>, acepta: boolean, autoriza: boolean): Promise<R> {
  const { supabase } = await requerirSesion('/anunciar');
  if (!acepta) return { error: 'Tenés que aceptar las condiciones de Pasamanos Ads' };
  const g = await supabase.rpc('ads_guardar_campana', { p: datos });
  if (g.error) return { error: g.error.message };
  const id = g.data as string;
  const e = await aceptar(supabase);
  if (e) return { error: e, id };
  const { data, error } = await supabase.rpc('ads_enviar_campana', { p_id: id, p_version: ADS_CONDICIONES.version, p_autoriza: autoriza });
  refrescar();
  if (error) return { error: error.message, id };
  return { id, estado: data as string };
}

export async function cancelarCampana(id: string): Promise<{ error?: string }> {
  const { supabase } = await requerirSesion('/anunciar');
  const { error } = await supabase.rpc('ads_cancelar_campana', { p_id: id });
  refrescar();
  return { error: error?.message };
}

export async function subirComprobante(campana: string, path: string): Promise<{ error?: string }> {
  const { supabase } = await requerirSesion('/anunciar');
  const { error } = await supabase.rpc('ads_subir_comprobante', { p_campana: campana, p_path: path });
  refrescar();
  return { error: error?.message };
}

export async function pausarCampana(id: string): Promise<{ error?: string }> {
  const { supabase } = await requerirSesion('/anunciar');
  const { error } = await supabase.rpc('ads_pausar', { p_id: id });
  refrescar();
  return { error: error?.message };
}

export async function reanudarCampana(id: string): Promise<{ error?: string }> {
  const { supabase } = await requerirSesion('/anunciar');
  const { error } = await supabase.rpc('ads_reanudar', { p_id: id });
  refrescar();
  return { error: error?.message };
}

/** Renovar: acepta la versión vigente de las condiciones y crea la campaña nueva con las fechas elegidas. */
export async function renovarCampana(id: string, desde: string, acepta: boolean): Promise<R> {
  const { supabase } = await requerirSesion('/anunciar');
  if (!acepta) return { error: 'Tenés que aceptar las condiciones de Pasamanos Ads' };
  const e = await aceptar(supabase);
  if (e) return { error: e };
  const { data, error } = await supabase.rpc('ads_renovar', { p_id: id, p_desde: desde || null, p_version: ADS_CONDICIONES.version });
  refrescar();
  if (error) return { error: error.message };
  return { id: data as string };
}

export async function solicitarPaquete(paquete: string, desde: string, presupuesto: number, mensaje: string): Promise<{ error?: string; numero?: number }> {
  const { supabase } = await requerirSesion('/anunciar');
  const { data, error } = await supabase.rpc('ads_solicitar_paquete', {
    p_paquete: paquete,
    p_desde: /^\d{4}-\d{2}-\d{2}$/.test(desde) ? desde : null,
    p_presupuesto: Math.max(0, Math.round(presupuesto || 0)),
    p_mensaje: mensaje.slice(0, 1000),
  });
  refrescar();
  if (error) return { error: error.message };
  return { numero: data as number };
}
