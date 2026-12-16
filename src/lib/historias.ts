import { precioConCampana } from '@/lib/campanas';
import { NOMBRE_TIENDA_OCULTO } from '@/lib/catalogo';
import type { Prenda, Tienda } from '@/lib/tipos';

/** Historias de tiendas (0072): fotos de 24 h con hasta 4 productos enlazados. Solo fotos por ahora. */

export const CATEGORIAS_HISTORIA = [
  { valor: 'novedades', label: 'Novedades' },
  { valor: 'ofertas', label: 'Ofertas' },
  { valor: 'calzados', label: 'Calzados' },
  { valor: 'ropa', label: 'Ropa' },
  { valor: 'accesorios', label: 'Accesorios' },
  { valor: 'mas', label: 'Más' },
] as const;

export type CategoriaHistoria = (typeof CATEGORIAS_HISTORIA)[number]['valor'];

export const MAX_PRODUCTOS_HISTORIA = 4;
export const MAX_HISTORIAS_DIA = 10;

export function nombreCategoriaHistoria(c: string) {
  return CATEGORIAS_HISTORIA.find((x) => x.valor === c)?.label ?? 'Historia';
}

/** Producto enlazado, listo para mostrar y para el carrito (con el precio de campaña ya aplicado) */
export type ProductoHistoria = {
  id: string;
  titulo: string;
  precio_gs: number;
  antes_gs: number | null;
  talle: string;
  foto: string;
  vendedor_id: string;
  vendedor_alias: string;
};

export type Historia = {
  id: string;
  foto: string;
  texto: string | null;
  categoria: string;
  creado_en: string;
  productos: ProductoHistoria[];
};

/** Una tienda con sus historias vigentes, de la más vieja a la más nueva (como Instagram) */
export type GrupoHistorias = {
  tienda: Pick<Tienda, 'id' | 'alias' | 'slug' | 'foto_perfil' | 'verificada'>;
  historias: Historia[];
  destacada: boolean;
  /** Nombre del círculo cuando no es la tienda (en la página de la tienda, la categoría: Novedades, Ofertas…) */
  titulo?: string;
  /** Clave del círculo; por defecto el id de la tienda */
  clave?: string;
};

/** Las historias de una tienda, en un círculo por categoría (para su propia página) */
export function porCategoria(g: GrupoHistorias): GrupoHistorias[] {
  return CATEGORIAS_HISTORIA.map((c) => ({
    ...g,
    titulo: c.label,
    clave: `${g.tienda.id}-${c.valor}`,
    historias: g.historias.filter((h) => h.categoria === c.valor),
  })).filter((x) => x.historias.length > 0);
}

/** Momento de la historia, corto: "hace 3 h" */
export function haceHistoria(iso: string) {
  const min = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
  if (min < 60) return min <= 1 ? 'recién' : `hace ${min} min`;
  return `hace ${Math.floor(min / 60)} h`;
}

const CLAVE_VISTAS = 'pm-historias-vistas';
const CLAVE_VISITANTE = 'pm-visitante';

/** Ids de historias que este navegador ya vio */
export function historiasVistas(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(CLAVE_VISTAS) || '[]') as string[]);
  } catch {
    return new Set();
  }
}

export function marcarVista(id: string) {
  try {
    const v = Array.from(historiasVistas()).filter((x) => x !== id);
    v.push(id);
    localStorage.setItem(CLAVE_VISTAS, JSON.stringify(v.slice(-400)));
  } catch {
    /* sin almacenamiento: no pasa nada */
  }
}

/** Id anónimo del navegador, para contar una vista por persona aunque no tenga sesión */
export function idVisitante(): string {
  try {
    let v = localStorage.getItem(CLAVE_VISITANTE);
    if (!v) {
      v = (crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`).replace(/-/g, '');
      localStorage.setItem(CLAVE_VISITANTE, v);
    }
    return v;
  } catch {
    return 'sin-almacenamiento';
  }
}

export function aProducto(p: Prenda): ProductoHistoria {
  const c = precioConCampana(p);
  return {
    id: p.id,
    titulo: p.titulo,
    precio_gs: c.precio,
    antes_gs: c.antes,
    talle: p.talle,
    foto: p.fotos?.[0] ?? '',
    vendedor_id: p.vendedor_id,
    vendedor_alias: p.vendedor_alias ?? NOMBRE_TIENDA_OCULTO,
  };
}
