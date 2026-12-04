import { crearClienteServidor } from '@/lib/supabase/server';
import type { Prenda, Tienda } from '@/lib/tipos';

export type FiltrosCatalogo = {
  q?: string;
  categoria?: string;
  talle?: string;
  estado?: string;
  precioMax?: number;
  /** Solo prendas cuyo vendedor declaró que no tienen detalles */
  sinDetalles?: boolean;
  orden?: 'recientes' | 'menor' | 'mayor';
  vendedor?: string;
  limite?: number;
};

/** Otras prendas de la misma tienda en el mismo talle, para sugerir en la ficha */
export async function consultarSugerencias(p: { id: string; vendedor_id: string; talle: string }, limite = 8): Promise<Prenda[]> {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) return [];
  const supabase = crearClienteServidor();
  const { data, error } = await supabase
    .from('catalogo')
    .select('*')
    .eq('vendedor_id', p.vendedor_id)
    .eq('talle', p.talle)
    .eq('estado', 'activa')
    .neq('id', p.id)
    .order('publicada_en', { ascending: false })
    .limit(limite);
  if (error) {
    console.error('sugerencias', error.message);
    return [];
  }
  return (data ?? []) as Prenda[];
}

export async function consultarCatalogo(f: FiltrosCatalogo = {}): Promise<Prenda[]> {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) return [];
  const supabase = crearClienteServidor();
  let consulta = supabase.from('catalogo').select('*').eq('estado', 'activa');
  if (f.vendedor) consulta = consulta.eq('vendedor_id', f.vendedor);
  if (f.categoria) consulta = consulta.eq('categoria', f.categoria);
  if (f.talle) consulta = consulta.eq('talle', f.talle);
  if (f.estado) consulta = consulta.eq('estado_prenda', f.estado);
  if (f.sinDetalles) consulta = consulta.contains('detalles', ['sin_detalles']);
  if (f.precioMax) consulta = consulta.lte('precio_gs', f.precioMax);
  if (f.q) {
    const t = f.q.replace(/[%,()]/g, ' ').trim();
    if (t) consulta = consulta.or(`titulo.ilike.%${t}%,marca.ilike.%${t}%,descripcion.ilike.%${t}%,color.ilike.%${t}%`);
  }
  if (f.orden === 'menor') consulta = consulta.order('precio_gs', { ascending: true });
  else if (f.orden === 'mayor') consulta = consulta.order('precio_gs', { ascending: false });
  // Por defecto: primero los productos destacados, después las tiendas Pro/Business, después lo más reciente
  else
    consulta = consulta
      .order('destacada', { ascending: false })
      .order('vendedor_premium', { ascending: false })
      .order('publicada_en', { ascending: false });
  const { data, error } = await consulta.limit(f.limite ?? 60);
  if (error) {
    console.error('catalogo', error.message);
    return [];
  }
  return (data ?? []) as Prenda[];
}

/** Tiendas con página propia (Pro y Business primero). Con `ciudad`, solo las de esa ciudad. */
export async function consultarTiendas(f: { ciudad?: string; soloPremium?: boolean; limite?: number } = {}): Promise<Tienda[]> {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) return [];
  const supabase = crearClienteServidor();
  let consulta = supabase.from('tiendas').select('*');
  if (f.soloPremium) consulta = consulta.eq('premium', true);
  const { data, error } = await consulta
    .order('premium', { ascending: false })
    .order('prendas_activas', { ascending: false })
    .limit(200);
  if (error) {
    console.error('tiendas', error.message);
    return [];
  }
  let tiendas = (data ?? []) as Tienda[];
  if (f.ciudad) tiendas = tiendas.filter((t) => mismaCiudad(t.ciudad, f.ciudad!));
  return tiendas.slice(0, f.limite ?? 200);
}

/** Compara ciudades escritas a mano: sin mayúsculas, tildes ni espacios de más. */
export function normalizarCiudad(c: string) {
  return c.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

export function mismaCiudad(a: string, b: string) {
  return normalizarCiudad(a) === normalizarCiudad(b);
}
