'use server';

import { revalidatePath } from 'next/cache';
import { requerirSesion } from '@/lib/sesion';

/** Marca o desmarca un banco o cooperativa del comprador (0054) */
export async function alternarEntidad(f: FormData) {
  const { supabase, user } = await requerirSesion('/cuenta/beneficios');
  const entidad = String(f.get('entidad') ?? '');
  if (!/^[0-9a-f-]{36}$/i.test(entidad)) return;
  if (f.get('mia') === '1') await supabase.from('perfil_entidades').delete().eq('perfil_id', user.id).eq('entidad_id', entidad);
  else await supabase.from('perfil_entidades').insert({ perfil_id: user.id, entidad_id: entidad });
  revalidatePath('/cuenta/beneficios');
}
