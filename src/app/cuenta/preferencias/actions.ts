'use server';

import { revalidatePath } from 'next/cache';
import { crearClienteServidor } from '@/lib/supabase/server';
import { DEPARTAMENTOS, limpiarPreferencias } from '@/lib/catalogo';
import { limpiarFechaNacimiento } from '@/lib/edad';
import { limpiarGenero } from '@/lib/genero';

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
  // Género (0091): si eligió uno queda como declarado (lo pone la base). Si lo deja vacío y
  // lo que había era una estimación del admin, no se toca.
  const genero = limpiarGenero(fd.get('genero'));
  const { data: actual } = await supabase.from('perfiles').select('*').eq('id', user.id).maybeSingle();
  const generoCambio =
    actual && 'genero' in actual && (genero ? genero !== actual.genero || actual.genero_origen !== 'declarado' : actual.genero_origen === 'declarado');
  let { error } = await supabase
    .from('perfiles')
    .update({ departamento, ciudad, ...prefs, fecha_nacimiento: fechaNacimiento, ...(generoCambio ? { genero, genero_origen: genero ? 'declarado' : null } : {}) })
    .eq('id', user.id);
  // Si las migraciones 0090/0091 todavía no corrieron, se guarda sin esos datos
  if (error && /fecha_nacimiento|genero/.test(error.message)) ({ error } = await supabase.from('perfiles').update({ departamento, ciudad, ...prefs }).eq('id', user.id));
  if (error) return { error: 'No pudimos guardar. Probá de nuevo.' };
  revalidatePath('/');
  return { ok: true };
}
