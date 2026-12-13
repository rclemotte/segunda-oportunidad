export type Prenda = {
  id: string;
  /** Pasamanos Ads (0065): sale como anuncio pagado, con la etiqueta "Patrocinado" */
  patrocinado?: boolean;
  campana_id?: string;
  pieza_id?: string;
  vendedor_id: string;
  titulo: string;
  descripcion: string;
  categoria: string;
  talle: string;
  marca: string;
  color: string;
  estado_prenda: string;
  /** nuevo, outlet, liquidacion, temporada_pasada o segunda_mano (0018) */
  origen?: string;
  precio_gs: number;
  precio_original_gs: number | null;
  /** Descuento individual vigente (0033): precio antes del descuento y su %. null / 0 si no tiene. */
  precio_lista_gs?: number | null;
  descuento_pct?: number;
  /** Participa en Pasamanos Multiplica (descuento por llevar varias de la tienda) */
  multiplica?: boolean;
  /** Campaña de la tienda que corre ahora (0036): oferta flash o liquidación, su % y cuándo termina */
  campana_pct?: number | null;
  campana_tipo?: 'flash' | 'liquidacion' | null;
  campana_hasta?: string | null;
  /** Pasamanos Club (0043): la tienda es Tienda Club y su mejor beneficio para esta prenda */
  tienda_club?: boolean;
  club_tipo?: 'pct' | 'monto' | null;
  club_valor?: number | null;
  club_minimo_gs?: number | null;
  /** Acceso anticipado Club (0044): hasta cuándo solo la pueden comprar socios */
  club_anticipado_hasta?: string | null;
  fotos: string[];
  estado: 'activa' | 'pausada' | 'reservada' | 'vendida' | 'retirada' | 'vencida';
  creado_en: string;
  publicada_en: string;
  vence_en?: string;
  /** null si la tienda no tiene suscripción vigente */
  vendedor_alias?: string | null;
  vendedor_ciudad?: string;
  vendedor_verificado?: boolean;
  vendedor_suscripto?: boolean;
  vendedor_premium?: boolean;
  /** Detalles declarados por el vendedor ('sin_detalles' o una lista). Vacío en prendas viejas. */
  detalles?: string[];
  detalles_nota?: string;
  /** Tipo de prenda (TIPOS_PRENDA). '' en prendas que no se pudieron clasificar. */
  tipo?: string;
  /** Unidades disponibles (1 en una prenda usada) */
  stock?: number;
  /** Destacado por la tienda (planes pagos) */
  destacada?: boolean;
  /** Dirección de la tienda (null si el plan no tiene tienda propia) */
  vendedor_slug?: string | null;
  /** Calzado: 'mujer', 'hombre', 'unisex' o '' (0024) */
  genero?: string;
};

export type Tienda = {
  id: string;
  alias: string;
  ciudad: string;
  verificada: boolean;
  premium: boolean;
  fundadora?: boolean;
  /** Tienda Club aprobada con Plan Profesional vigente (0043) */
  club?: boolean;
  prendas_activas: number;
  creado_en: string;
  slug: string;
  descripcion: string;
  /** Fotos que sube el vendedor (0068), rutas del bucket `prendas` */
  foto_perfil?: string | null;
  foto_portada?: string | null;
  /** Pasamanos Ads (0065): tienda destacada pagada */
  patrocinada?: boolean;
  campana_id?: string;
  pieza_id?: string;
};

export type ItemCarrito = {
  id: string;
  titulo: string;
  precio_gs: number;
  talle: string;
  foto: string;
  vendedor_id: string;
  vendedor_alias: string;
};
