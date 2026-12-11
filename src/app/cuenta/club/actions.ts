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
