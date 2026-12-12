// Parámetros de la URL de Explorar (/buscar). Compartido entre la página y el panel de filtros.

export type ParamsBusqueda = {
  q?: string;
  /** Prendas de un solo vendedor ("Ver más productos del vendedor" para tiendas sin página propia) */
  vendedor?: string;
  categoria?: string;
  tipo?: string;
  /** Solo en Calzados: mujer u hombre */
  genero?: string;
  marca?: string;
  talle?: string;
  color?: string;
  estado?: string;
  origen?: string;
  sin_detalles?: string;
  min?: string;
  max?: string;
  orden?: string;
  /** '1' = ver todo, sin priorizar los talles e intereses del perfil */
  todo?: string;
  /** Pasamanos Club (0043): '1' = solo Tiendas Club */
  club?: string;
  /** Descuento Club mínimo (%) */
  club_min?: string;
  /** Ciudad del vendedor */
  ciudad?: string;
};

export const CLAVES: (keyof ParamsBusqueda)[] = ['q', 'vendedor', 'categoria', 'genero', 'tipo', 'marca', 'talle', 'color', 'estado', 'origen', 'sin_detalles', 'min', 'max', 'orden', 'todo', 'club', 'club_min', 'ciudad'];

export function armarUrl(actual: ParamsBusqueda, cambio: Partial<ParamsBusqueda> = {}) {
  const p = new URLSearchParams();
  const todo = { ...actual, ...cambio };
  CLAVES.forEach((k) => {
    const v = todo[k];
    if (v) p.set(k, v);
  });
  const s = p.toString();
  return s ? `/buscar?${s}` : '/buscar';
}
