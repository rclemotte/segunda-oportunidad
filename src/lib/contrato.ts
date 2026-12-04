import { createHash } from 'crypto';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import type { SupabaseClient } from '@supabase/supabase-js';
import { CONTRATO_TEXTO, CONTRATO_VERSION } from '@/legal/contrato';

export type Aceptacion = {
  id: string;
  version: string;
  hash_texto: string;
  tipo: 'aceptacion' | 'confirmacion';
  aceptado_en: string;
  ip: string;
  user_agent: string;
  sesion_id: string;
};

/** Huella SHA-256 del texto del contrato vigente: prueba de qué texto exacto se aceptó */
export function hashContrato(texto = CONTRATO_TEXTO) {
  return createHash('sha256').update(texto, 'utf8').digest('hex');
}

/** ¿La cuenta aceptó la versión vigente? Si la base todavía no tiene la migración 0021, no frena. */
export async function contratoAceptado(supabase: SupabaseClient): Promise<boolean> {
  const { data, error } = await supabase.rpc('contrato_aceptado');
  if (error) {
    console.error('contrato_aceptado', error.message);
    return true;
  }
  return data === true;
}

/** Para las pantallas donde se opera (comprar, vender, revender…): sin contrato aceptado, va a /contrato */
export async function requerirContrato(supabase: SupabaseClient, volver: string) {
  if (!(await contratoAceptado(supabase))) redirect(`/contrato?volver=${encodeURIComponent(volver)}`);
}

/** Guarda la aceptación con IP, navegador y sesión (la sesión la toma la base del token) */
export async function registrarAceptacion(supabase: SupabaseClient, tipo: 'aceptacion' | 'confirmacion' = 'aceptacion') {
  const h = headers();
  const ip = (h.get('x-forwarded-for') ?? '').split(',')[0].trim() || h.get('x-real-ip') || '';
  const { error } = await supabase.rpc('aceptar_contrato', {
    p_version: CONTRATO_VERSION,
    p_hash: hashContrato(),
    p_ip: ip,
    p_user_agent: (h.get('user-agent') ?? '').slice(0, 400),
    p_tipo: tipo,
  });
  return { error: error?.message };
}

export async function misAceptaciones(supabase: SupabaseClient, userId: string): Promise<Aceptacion[]> {
  const { data } = await supabase
    .from('aceptaciones_contrato')
    .select('id, version, hash_texto, tipo, aceptado_en, ip, user_agent, sesion_id')
    .eq('perfil_id', userId)
    .order('aceptado_en', { ascending: false });
  return (data ?? []) as Aceptacion[];
}

/** Fecha y hora en Paraguay, para el registro */
export function fechaHoraPy(iso: string) {
  return new Intl.DateTimeFormat('es-PY', { dateStyle: 'long', timeStyle: 'medium', timeZone: 'America/Asuncion' }).format(new Date(iso));
}
