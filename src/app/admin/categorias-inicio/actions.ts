'use server';

import { revalidatePath } from 'next/cache';
import { requerirAdmin } from '@/lib/sesion';
import { PRINCIPALES } from '@/components/inicio/CategoriasVisuales';

import { BANNERS_PORTADA } from '@/lib/portada';

const CATEGORIAS = PRINCIPALES.map((c) => c.slug);
const SLUGS = [...CATEGORIAS, ...BANNERS_PORTADA.map((b) => b.slug)];

/** Admin → Marketing → Categorías del inicio (0076): guardar la foto elegida o volver a la automática */
export async function guardarFotosCategoria(slug: string, fotos: string[] | null): Promise<{ error?: string }> {
  if (!SLUGS.includes(slug)) return { error: 'Categoría no válida.' };
  const { supabase, user } = await requerirAdmin();
  const { data: anterior } = await supabase.from('categorias_inicio').select('fotos').eq('slug', slug).maybeSingle();

  if (fotos === null) {
    const { error } = await supabase.from('categorias_inicio').delete().eq('slug', slug);
    if (error) return { error: error.message };
  } else {
    if (fotos.length < 1 || fotos.length > 2) return { error: 'Elegí una o dos fotos.' };
    // Vale una foto subida acá (<admin>/portada/) o una foto de una prenda publicada
    for (const f of fotos) {
      if (f.startsWith(`${user.id}/portada/`)) continue;
      const { data: prenda } = await supabase.from('prendas').select('id').contains('fotos', [f]).limit(1).maybeSingle();
      if (!prenda) return { error: 'Foto no válida.' };
    }
    const { error } = await supabase
      .from('categorias_inicio')
      .upsert({ slug, fotos, actualizado_por: user.id, actualizado_en: new Date().toISOString() });
    if (error)
      return {
        error: error.message.includes('categorias_inicio')
          ? `Falta correr la migración ${slug.startsWith('portada-') ? '0077' : '0076'} en Supabase.`
          : error.message,
      };
  }

  // Borra del bucket las fotos viejas subidas acá que ya no se usan. Nunca las de prendas (Storage tampoco deja borrar las de otro admin)
  const viejas = ((anterior?.fotos as string[] | undefined) ?? []).filter(
    (f) => !(fotos ?? []).includes(f) && f.startsWith(`${user.id}/portada/`),
  );
  if (viejas.length) await supabase.storage.from('prendas').remove(viejas);

  revalidatePath('/admin/categorias-inicio');
  revalidatePath('/');
  return {};
}

export type FotoPrenda = { id: string; titulo: string; fotos: string[] };

/** Galería para elegir: prendas activas de la categoría, más nuevas primero (destacadas antes), con todas sus fotos */
export async function fotosDePrendas(slug: string, buscar: string, todas: boolean): Promise<{ prendas?: FotoPrenda[]; error?: string }> {
  const { supabase } = await requerirAdmin();
  let q = supabase.from('catalogo').select('id, titulo, fotos').eq('estado', 'activa');
  if (!todas && CATEGORIAS.includes(slug)) q = q.eq('categoria', slug);
  const t = buscar.trim().replace(/[%,()]/g, ' ').slice(0, 60);
  if (t) q = q.ilike('titulo', `%${t}%`);
  const { data, error } = await q.order('destacada', { ascending: false }).order('publicada_en', { ascending: false }).limit(60);
  if (error) return { error: error.message };
  return { prendas: ((data ?? []) as FotoPrenda[]).filter((p) => p.fotos?.length) };
}
