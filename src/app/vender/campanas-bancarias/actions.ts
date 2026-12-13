'use server';

import { revalidatePath } from 'next/cache';
import { requerirSesion } from '@/lib/sesion';

export async function adherirCampana(f: FormData): Promise<{ error?: string }> {
  const { supabase } = await requerirSesion('/vender/campanas-bancarias');
  const { error } = await supabase.rpc('adherir_campana_bancaria', { p_promo: String(f.get('promo')), p_adherir: f.get('adherir') === '1' });
  revalidatePath('/vender/campanas-bancarias');
  revalidatePath('/beneficios');
  return { error: error?.message };
}
