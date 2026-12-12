'use server';

import { revalidatePath } from 'next/cache';
import { crearClienteServidor } from '@/lib/supabase/server';

/** Pasamanos Club y avisos por WhatsApp (0036): los elige el comprador */
export async function guardarClub(d: { club: boolean; whatsapp: boolean }): Promise<{ error?: string }> {
  const supabase = crearClienteServidor();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: 'Tu sesión expiró.' };
  const { error } = await supabase.from('perfiles').update({ club_socio: !!d.club, acepta_whatsapp: !!d.whatsapp }).eq('id', user.id);
  if (error) return { error: /club_socio|acepta_whatsapp/.test(error.message) ? 'Falta actualizar la base (migración 0036). Avisá al administrador.' : error.message };
  revalidatePath('/cuenta/club');
  revalidatePath('/cuenta');
  return {};
}

/** Código de quien me invitó (0047): antes de la primera compra */
export async function cargarReferido(codigo: string): Promise<{ error?: string; estado?: string }> {
  const supabase = crearClienteServidor();
  const { data, error } = await supabase.rpc('registrar_referido', { p_codigo: codigo });
  if (error) return { error: /registrar_referido/.test(error.message) ? 'Falta actualizar la base (migración 0047). Avisá al administrador.' : error.message };
  revalidatePath('/cuenta/club');
  return { estado: String(data) };
}

/** Qué avisos recibe (0047): en la app siempre llegan los de compras; estos son opcionales */
export async function guardarAvisos(d: { email: boolean; puntos: boolean; promos: boolean; cupones: boolean }): Promise<{ error?: string }> {
  const supabase = crearClienteServidor();
  const { error } = await supabase.rpc('guardar_mis_avisos', { p: d });
  if (error) return { error: error.message };
  revalidatePath('/cuenta/club');
  return {};
}
