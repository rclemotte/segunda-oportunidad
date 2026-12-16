import { crearClienteServidor } from '@/lib/supabase/server';
import type { Prenda } from '@/lib/tipos';
import { aProducto, type GrupoHistorias, type ProductoHistoria } from '@/lib/historias';

type FilaHistoria = {
  id: string;
  vendedor_id: string;
  foto: string;
  texto: string | null;
  categoria: string;
  prendas: string[];
  destacada: boolean;
  creado_en: string;
};

/**
 * Historias vigentes, agrupadas por tienda. Con `vendedor`, solo las de esa tienda.
 * Orden de las tiendas: las que el admin destacó, después la que publicó más reciente.
 */
export async function consultarHistorias(f: { vendedor?: string; limiteTiendas?: number } = {}): Promise<GrupoHistorias[]> {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) return [];
  const supabase = crearClienteServidor();
  let q = supabase
    .from('tienda_historias')
    .select('id, vendedor_id, foto, texto, categoria, prendas, destacada, creado_en')
    .eq('estado', 'publicada')
    .gt('vence_en', new Date().toISOString());
  if (f.vendedor) q = q.eq('vendedor_id', f.vendedor);
  const { data, error } = await q.order('creado_en', { ascending: true }).limit(300);
  if (error) {
    // Antes de correr 0072 la tabla no existe: el inicio sigue igual, sin historias
    if (!/does not exist|schema cache/i.test(error.message)) console.error('historias', error.message);
    return [];
  }
  const filas = (data ?? []) as FilaHistoria[];
  if (!filas.length) return [];

  const vendedores = Array.from(new Set(filas.map((h) => h.vendedor_id)));
  const idsPrendas = Array.from(new Set(filas.flatMap((h) => h.prendas ?? [])));
  const [{ data: tiendas }, { data: prendas }] = await Promise.all([
    supabase.from('tiendas').select('id, alias, slug, foto_perfil, verificada').in('id', vendedores),
    idsPrendas.length
      ? supabase.from('catalogo').select('*').in('id', idsPrendas).eq('estado', 'activa')
      : Promise.resolve({ data: [] as Prenda[] }),
  ]);
  const porTienda = new Map(((tiendas ?? []) as GrupoHistorias['tienda'][]).map((t) => [t.id, t]));
  const porPrenda = new Map(((prendas ?? []) as Prenda[]).map((p) => [p.id, aProducto(p)]));

  const grupos = new Map<string, GrupoHistorias & { ultima: string }>();
  for (const h of filas) {
    const tienda = porTienda.get(h.vendedor_id);
    // Tienda que ya no se muestra (bajó de plan o está suspendida): sus historias no salen
    if (!tienda) continue;
    const g = grupos.get(h.vendedor_id) ?? { tienda, historias: [], destacada: false, ultima: h.creado_en };
    g.historias.push({
      id: h.id,
      foto: h.foto,
      texto: h.texto,
      categoria: h.categoria,
      creado_en: h.creado_en,
      // Solo productos que siguen a la venta
      productos: (h.prendas ?? []).map((id) => porPrenda.get(id)).filter((p): p is ProductoHistoria => !!p),
    });
    g.destacada ||= h.destacada;
    if (h.creado_en > g.ultima) g.ultima = h.creado_en;
    grupos.set(h.vendedor_id, g);
  }
  return Array.from(grupos.values())
    .sort((a, b) => Number(b.destacada) - Number(a.destacada) || b.ultima.localeCompare(a.ultima))
    .slice(0, f.limiteTiendas ?? 30)
    .map(({ ultima: _ultima, ...g }) => g);
}
