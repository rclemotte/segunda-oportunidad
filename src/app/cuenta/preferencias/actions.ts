'use server';

import { revalidatePath } from 'next/cache';
import { crearClienteServidor } from '@/lib/supabase/server';
import { DEPARTAMENTOS, limpiarPreferencias } from '@/lib/catalogo';

export async function guardarPreferencias(_: unknown, fd: FormData): Promise<{ ok?: boolean; error?: string }> {
  const supabase = crearClienteServidor();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: 'Ingresá de nuevo.' };
  const departamento = String(fd.get('departamento') ?? '');
  const ciudad = String(fd.get('ciudad') ?? '').trim().slice(0, 60);
  if (!DEPARTAMENTOS.includes(departamento) || !ciudad) return { error: 'Elegí tu departamento y escribí tu ciudad.' };
  let prefs = limpiarPreferencias(null);
  try {
    prefs = limpiarPreferencias(JSON.parse(String(fd.get('preferencias') ?? '{}')));
  } catch {
    /* vacío */
  }
  const { error } = await supabase.from('perfiles').update({ departamento, ciudad, ...prefs }).eq('id', user.id);
  if (error) return { error: 'No pudimos guardar. Probá de nuevo.' };
  revalidatePath('/');
  return { ok: true };
}
