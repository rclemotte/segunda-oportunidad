import type { crearClienteServidor } from '@/lib/supabase/server';
import type { Anunciante, Campana, Espacio, Pieza } from '@/lib/ads';
import type { PrendaMini } from './TarjetaCampana';

/** Anunciantes, espacios, piezas y fotos de las campañas que se listan en el admin. */
export async function completarCampanas(supabase: ReturnType<typeof crearClienteServidor>, campanas: Campana[]) {
  const ids = campanas.map((c) => c.id);
  const [{ data: an }, { data: es }, { data: pz }] = await Promise.all([
    supabase.from('ads_anunciantes').select('*').in('id', Array.from(new Set(campanas.map((c) => c.anunciante_id)))),
    supabase.from('ads_espacios').select('*'),
    ids.length ? supabase.from('ads_piezas').select('*').in('campana_id', ids).order('orden') : Promise.resolve({ data: [] }),
  ]);
  const piezas = (pz ?? []) as Pieza[];
  const prendaIds = piezas.map((p) => p.prenda_id).filter(Boolean) as string[];
  const { data: prs } = prendaIds.length ? await supabase.from('prendas').select('id, titulo, fotos, estado').in('id', prendaIds) : { data: [] };
  return {
    anunciantes: new Map(((an ?? []) as Anunciante[]).map((a) => [a.id, a])),
    espacios: new Map(((es ?? []) as Espacio[]).map((e) => [e.codigo, e])),
    piezasDe: (id: string) => piezas.filter((p) => p.campana_id === id),
    prendasDe: (id: string) => {
      const ids2 = piezas.filter((p) => p.campana_id === id).map((p) => p.prenda_id);
      return ((prs ?? []) as PrendaMini[]).filter((p) => ids2.includes(p.id));
    },
  };
}
