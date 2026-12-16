'use server';

import { revalidatePath } from 'next/cache';
import { crearClienteServidor } from '@/lib/supabase/server';
import { CATEGORIAS_HISTORIA, MAX_PRODUCTOS_HISTORIA } from '@/lib/historias';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function mensaje(e: string) {
  if (/tienda_historias|historia_antes/.test(e) && /does not exist|schema cache/.test(e)) return 'Falta actualizar la base (migración 0072). Avisá al administrador.';
  if (/row-level security/.test(e)) return 'Las historias son para tiendas con página propia (desde el plan Habitual).';
  return e;
}

/** Publica una historia de 24 h (0072). La foto ya está subida en <user_id>/historias/. */
export async function crearHistoria(d: { foto: string; texto: string; categoria: string; prendas: string[] }): Promise<{ error?: string }> {
  const supabase = crearClienteServidor();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: 'Tu sesión expiró.' };
  if (!new RegExp(`^${user.id}/historias/[\\w.-]+$`).test(d.foto)) return { error: 'Foto no válida.' };
  if (!CATEGORIAS_HISTORIA.some((c) => c.valor === d.categoria)) return { error: 'Elegí una categoría.' };
  const texto = d.texto.trim().slice(0, 140);
  const prendas = Array.from(new Set(d.prendas.filter((x) => UUID.test(x)))).slice(0, MAX_PRODUCTOS_HISTORIA);
  const { error } = await supabase.from('tienda_historias').insert({ vendedor_id: user.id, foto: d.foto, texto: texto || null, categoria: d.categoria, prendas });
  if (error) return { error: mensaje(error.message) };
  revalidatePath('/vender/historias');
  revalidatePath('/');
  return {};
}

/** Borra una historia propia y su foto */
export async function borrarHistoria(id: string): Promise<{ error?: string }> {
  if (!UUID.test(id)) return { error: 'Historia no válida.' };
  const supabase = crearClienteServidor();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: 'Tu sesión expiró.' };
  const { data, error } = await supabase.from('tienda_historias').delete().eq('id', id).eq('vendedor_id', user.id).select('foto').maybeSingle();
  if (error) return { error: mensaje(error.message) };
  if (data?.foto) await supabase.storage.from('prendas').remove([data.foto]);
  revalidatePath('/vender/historias');
  revalidatePath('/');
  return {};
}
