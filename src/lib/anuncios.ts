// Pasamanos Ads (0065): qué anuncios mostrar en cada lugar. Solo del lado del servidor.
// Segmentación contextual: categoría, búsqueda, departamento del comprador, hora, perfil y canal.
// El tope por persona y día lo lleva una cookie del navegador (VistoAnuncio la suma); no se guarda nada en la base.
import { cookies } from 'next/headers';
import { crearClienteServidor } from '@/lib/supabase/server';
import type { Prenda, Tienda } from '@/lib/tipos';
import { COOKIE_VISTOS, hoyPy, leerVistos } from '@/lib/anunciosVistos';

export type ItemAnuncio = {
  campana_id: string;
  pieza_id: string;
  prenda_id?: string;
  vendedor_id?: string;
  proveedor_id?: string;
  nombre?: string;
  rubro?: string;
  ciudad?: string;
  lotes?: string[];
  lote_id?: string;
  imagen?: string | null;
  imagen_movil?: string | null;
  titulo?: string;
  texto?: string;
  enlace?: string;
  exclusivo?: boolean;
};

export type ContextoAnuncio = {
  categoria?: string;
  busqueda?: string;
  departamento?: string;
  canal?: 'minorista' | 'mayorista';
  excluir?: string[];
  excluir_vendedor?: string;
  limite?: number;
};

export type Servidos = { cada: number; items: ItemAnuncio[] };

const VACIO: Servidos = { cada: 6, items: [] };

export async function servirAnuncios(espacio: string, ctx: ContextoAnuncio = {}): Promise<Servidos> {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) return VACIO;
  try {
    const supabase = crearClienteServidor();
    const vistos = leerVistos(cookies().get(COOKIE_VISTOS)?.value, hoyPy());
    const { data, error } = await supabase.rpc('ads_servir', { p_espacio: espacio, p: { ...ctx, vistos } });
    if (error) {
      // Sin la migración 0065 todavía, la app sigue igual, sin anuncios
      console.error('ads_servir', espacio, error.message);
      return VACIO;
    }
    const r = (data ?? VACIO) as Servidos;
    return { cada: Number(r.cada) || 6, items: Array.isArray(r.items) ? r.items : [] };
  } catch (e) {
    console.error('ads_servir', espacio, e);
    return VACIO;
  }
}

/** Productos patrocinados de un espacio, ya como tarjetas del catálogo (marcados `patrocinado`). */
export async function prendasPatrocinadas(espacio: 'producto' | 'busqueda' | 'ficha', ctx: ContextoAnuncio = {}): Promise<{ cada: number; prendas: Prenda[] }> {
  const s = await servirAnuncios(espacio, ctx);
  const ids = s.items.map((i) => i.prenda_id).filter((x): x is string => !!x);
  if (!ids.length) return { cada: s.cada, prendas: [] };
  const supabase = crearClienteServidor();
  const { data, error } = await supabase.from('catalogo').select('*').in('id', ids).eq('estado', 'activa');
  if (error) {
    console.error('patrocinadas', error.message);
    return { cada: s.cada, prendas: [] };
  }
  const porId = new Map(((data ?? []) as Prenda[]).map((p) => [p.id, p]));
  const prendas = s.items
    .filter((i) => i.prenda_id && porId.has(i.prenda_id))
    .map((i) => ({ ...porId.get(i.prenda_id!)!, patrocinado: true, campana_id: i.campana_id }));
  return { cada: s.cada, prendas };
}

/** Tiendas patrocinadas, con los mismos datos que la lista de tiendas. */
export async function tiendasPatrocinadas(ctx: ContextoAnuncio = {}): Promise<Tienda[]> {
  const s = await servirAnuncios('tienda', { limite: 4, ...ctx });
  const ids = s.items.map((i) => i.vendedor_id).filter((x): x is string => !!x);
  if (!ids.length) return [];
  const supabase = crearClienteServidor();
  const { data, error } = await supabase.from('tiendas').select('*').in('id', ids);
  if (error) {
    console.error('tiendas patrocinadas', error.message);
    return [];
  }
  const porId = new Map(((data ?? []) as Tienda[]).map((t) => [t.id, t]));
  return s.items
    .filter((i) => i.vendedor_id && porId.has(i.vendedor_id))
    .map((i) => ({ ...porId.get(i.vendedor_id!)!, patrocinada: true, campana_id: i.campana_id }));
}

/**
 * Mezcla los patrocinados con la lista normal: el primero en el 2º lugar y después uno cada `cada` productos,
 * así nunca hay más de uno cada `cada`. Saca de la lista normal los que ya salen como patrocinados.
 */
export function intercalar(organicas: Prenda[], patrocinadas: Prenda[], cada: number): Prenda[] {
  // Sin resultados propios no se rellena con anuncios
  if (!patrocinadas.length || !organicas.length) return organicas;
  const ids = new Set(patrocinadas.map((p) => p.id));
  const resto = organicas.filter((p) => !ids.has(p.id));
  const salida: Prenda[] = [];
  let k = 0;
  resto.forEach((p, i) => {
    if (i === 1 || (i > 1 && (i - 1) % cada === 0)) {
      if (k < patrocinadas.length) salida.push(patrocinadas[k++]);
    }
    salida.push(p);
  });
  // Un solo resultado: el anuncio va después
  if (k === 0 && resto.length === 1) salida.push(patrocinadas[0]);
  return salida;
}

/** Ids de campañas que se mostraron, para sumarlas al tope diario (VistoAnuncio). */
export function campanasDe(xs: { campana_id?: string }[]): string[] {
  return Array.from(new Set(xs.map((x) => x.campana_id).filter((x): x is string => !!x)));
}
