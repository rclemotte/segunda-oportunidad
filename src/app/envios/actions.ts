'use server';

import { createHash } from 'crypto';
import { headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { requerirSesion } from '@/lib/sesion';
import { ENVIOS_CONDICIONES, type DocumentoEnvios } from '@/legal/envios';

type R = { error?: string; id?: string };

function refrescar() {
  revalidatePath('/envios', 'layout');
  revalidatePath('/admin/pasamanos-envios', 'layout');
}

async function aceptar(supabase: Awaited<ReturnType<typeof requerirSesion>>['supabase'], doc: DocumentoEnvios) {
  const c = ENVIOS_CONDICIONES[doc];
  const h = headers();
  const ip = (h.get('x-forwarded-for') ?? '').split(',')[0].trim() || h.get('x-real-ip') || '';
  const { error } = await supabase.rpc('pe_aceptar', {
    p_documento: doc,
    p_version: c.version,
    p_hash: createHash('sha256').update(c.texto, 'utf8').digest('hex'),
    p_ip: ip,
    p_user_agent: (h.get('user-agent') ?? '').slice(0, 400),
  });
  return error?.message;
}

export async function guardarComercio(datos: Record<string, unknown>, acepta: boolean): Promise<R> {
  const { supabase } = await requerirSesion('/envios/comercio');
  if (!acepta) return { error: 'Tenés que aceptar las condiciones de Pasamanos Envíos' };
  const { data, error } = await supabase.rpc('pe_solicitar_comercio', { p: datos });
  if (error) return { error: error.message };
  const e = await aceptar(supabase, 'comercio');
  refrescar();
  if (e) return { error: e };
  return { id: data as string };
}

export async function guardarSucursal(datos: Record<string, unknown>): Promise<R> {
  const { supabase } = await requerirSesion('/envios/comercio');
  const { data, error } = await supabase.rpc('pe_guardar_sucursal', { p: datos });
  refrescar();
  if (error) return { error: error.message };
  return { id: data as string };
}

export async function guardarConductor(datos: Record<string, unknown>, acepta: boolean): Promise<R> {
  const { supabase } = await requerirSesion('/envios/conductor');
  if (!acepta) return { error: 'Tenés que aceptar las condiciones para conductores' };
  const { data, error } = await supabase.rpc('pe_solicitar_conductor', { p: datos });
  if (error) return { error: error.message };
  const e = await aceptar(supabase, 'conductor');
  refrescar();
  if (e) return { error: e };
  return { id: data as string };
}

export async function guardarVehiculo(datos: Record<string, unknown>): Promise<R> {
  const { supabase } = await requerirSesion('/envios/conductor');
  const { data, error } = await supabase.rpc('pe_guardar_vehiculo', { p: datos });
  refrescar();
  if (error) return { error: error.message };
  return { id: data as string };
}

export async function cargarDocumento(d: {
  dueno: 'conductor' | 'vehiculo' | 'comercio';
  duenoId: string;
  tipo: string;
  archivos: string[];
  numero?: string;
  vence?: string | null;
}): Promise<R> {
  const { supabase } = await requerirSesion('/envios');
  const { data, error } = await supabase.rpc('pe_cargar_documento', {
    p_dueno: d.dueno,
    p_dueno_id: d.duenoId,
    p_tipo: d.tipo,
    p_archivos: d.archivos,
    p_numero: d.numero ?? '',
    p_vence: d.vence || null,
  });
  refrescar();
  if (error) return { error: error.message };
  return { id: data as string };
}
