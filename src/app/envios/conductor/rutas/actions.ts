'use server';

import { revalidatePath } from 'next/cache';
import { requerirSesion } from '@/lib/sesion';

function refrescar() {
  revalidatePath('/envios/conductor', 'layout');
  revalidatePath('/admin/pasamanos-envios', 'layout');
}

export async function aceptarRuta(ruta: string, vehiculo: string) {
  const { supabase } = await requerirSesion('/envios/conductor/rutas');
  const { error } = await supabase.rpc('pe_aceptar_ruta', { p_ruta: ruta, p_vehiculo: vehiculo });
  refrescar();
  return { error: error?.message };
}

export async function soltarRuta(ruta: string, motivo?: string) {
  const { supabase } = await requerirSesion('/envios/conductor/rutas');
  const { error } = await supabase.rpc('pe_soltar_ruta', { p_ruta: ruta, p_motivo: motivo ?? '' });
  refrescar();
  return { error: error?.message };
}

// ── Ruta en curso (0061) ──

type Gps = { lat: number | null; lng: number | null };

export async function iniciarRuta(ruta: string, g: Gps) {
  const { supabase } = await requerirSesion('/envios/conductor/rutas');
  const { error } = await supabase.rpc('pe_iniciar_ruta', { p_ruta: ruta, p_lat: g.lat, p_lng: g.lng });
  refrescar();
  return { error: error?.message };
}

export async function retirar(ruta: string, codigo: string, fotos: string[], g: Gps) {
  const { supabase } = await requerirSesion('/envios/conductor/rutas');
  const { data, error } = await supabase.rpc('pe_retirar', { p_ruta: ruta, p_codigo: codigo, p_fotos: fotos, p_lat: g.lat, p_lng: g.lng });
  refrescar();
  return { error: error?.message, dato: data as { codigo: string; destinatario: string; pendientes: number } | null };
}

export async function noRetirado(ruta: string, envio: string, motivo: string, g: Gps) {
  const { supabase } = await requerirSesion('/envios/conductor/rutas');
  const { error } = await supabase.rpc('pe_no_retirado', { p_ruta: ruta, p_envio: envio, p_motivo: motivo, p_lat: g.lat, p_lng: g.lng });
  refrescar();
  return { error: error?.message };
}

export async function entregar(ruta: string, envio: string, codigo: string, fotos: string[], g: Gps) {
  const { supabase } = await requerirSesion('/envios/conductor/rutas');
  const { data, error } = await supabase.rpc('pe_entregar', { p_ruta: ruta, p_envio: envio, p_codigo: codigo, p_fotos: fotos, p_lat: g.lat, p_lng: g.lng });
  refrescar();
  if (error) return { error: error.message };
  const r = data as { ok: boolean; mensaje?: string };
  return { error: r.ok ? undefined : r.mensaje ?? 'Código incorrecto' };
}

export async function entregaFallida(ruta: string, envio: string, motivo: string, fotos: string[], g: Gps) {
  const { supabase } = await requerirSesion('/envios/conductor/rutas');
  const { error } = await supabase.rpc('pe_entrega_fallida', { p_ruta: ruta, p_envio: envio, p_motivo: motivo, p_fotos: fotos, p_lat: g.lat, p_lng: g.lng });
  refrescar();
  return { error: error?.message };
}

export async function devolver(ruta: string, envio: string, fotos: string[], g: Gps) {
  const { supabase } = await requerirSesion('/envios/conductor/rutas');
  const { error } = await supabase.rpc('pe_devolver', { p_ruta: ruta, p_envio: envio, p_fotos: fotos, p_lat: g.lat, p_lng: g.lng });
  refrescar();
  return { error: error?.message };
}

/** Punto GPS mientras la pantalla está abierta. No refresca la página. */
export async function posicion(ruta: string, lat: number, lng: number, precision: number | null) {
  const { supabase } = await requerirSesion('/envios/conductor/rutas');
  const { error } = await supabase.rpc('pe_posicion', { p_ruta: ruta, p_lat: lat, p_lng: lng, p_precision: precision });
  return { error: error?.message };
}

export async function finalizarRuta(ruta: string) {
  const { supabase } = await requerirSesion('/envios/conductor/rutas');
  const { error } = await supabase.rpc('pe_finalizar_ruta', { p_ruta: ruta });
  refrescar();
  return { error: error?.message };
}
