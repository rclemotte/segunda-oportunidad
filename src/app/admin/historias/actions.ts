'use server';

import { revalidatePath } from 'next/cache';
import { requerirAdmin } from '@/lib/sesion';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Admin → Historias (0072): ocultar o mostrar, destacar (sale primera en el inicio) o borrar una historia */
export async function moderarHistoria(id: string, accion: 'ocultar' | 'mostrar' | 'destacar' | 'quitar_destacada' | 'borrar'): Promise<{ error?: string }> {
  if (!UUID.test(id)) return { error: 'Historia no válida.' };
  const { supabase } = await requerirAdmin();
  if (accion === 'borrar') {
    const { data, error } = await supabase.from('tienda_historias').delete().eq('id', id).select('foto').maybeSingle();
    if (error) return { error: error.message };
    if (data?.foto) await supabase.storage.from('prendas').remove([data.foto]);
  } else {
    const cambios =
      accion === 'ocultar' ? { estado: 'oculta' } : accion === 'mostrar' ? { estado: 'publicada' } : { destacada: accion === 'destacar' };
    const { error } = await supabase.from('tienda_historias').update(cambios).eq('id', id);
    if (error) return { error: error.message };
  }
  revalidatePath('/admin/historias');
  revalidatePath('/');
  return {};
}
