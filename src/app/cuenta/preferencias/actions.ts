'use server';

import { revalidatePath } from 'next/cache';
import { crearClienteServidor } from '@/lib/supabase/server';
import { DEPARTAMENTOS, limpiarPreferencias } from '@/lib/catalogo';
import { limpiarFechaNacimiento } from '@/lib/edad';

export async function guardarPreferencias(_: unknown, fd: FormData): Promise<{ ok?: boolean; error?: string }> {
  const supabase = crearClienteServidor();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: 'Ingresá de nuevo.' };
  const departamento = String(fd.get('departamento') ?? '');
  const ciudad = String(fd.get('ciudad') ?? '').trim().slice(0, 60);
  if (!DEPARTAMENTOS.includes(departamento) || !ciudad) return { error: 'Elegí tu departamento y escribí tu ciudad.' };
  const fechaNacimiento = limpiarFechaNacimiento(fd.get('fecha_nacimiento'));
  if (fechaNacimiento === 'invalida') return { error: 'Revisá tu fecha de nacimiento (o dejala vacía).' };
  let prefs = limpiarPreferencias(null);
  try {
    prefs = limpiarPreferencias(JSON.parse(String(fd.get('preferencias') ?? '{}')));
  } catch {
    /* vacío */
  }
  let { error } = await supabase.from('perfiles').update({ departamento, ciudad, ...prefs, fecha_nacimiento: fechaNacimiento }).eq('id', user.id);
  // Si la migración 0090 todavía no corrió, se guarda sin la fecha
  if (error && /fecha_nacimiento/.test(error.message)) ({ error } = await supabase.from('perfiles').update({ departamento, ciudad, ...prefs }).eq('id', user.id));
  if (error) return { error: 'No pudimos guardar. Probá de nuevo.' };
  revalidatePath('/');
  return { ok: true };
}
