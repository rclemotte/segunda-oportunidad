// Pasamanos Ads (0063): tipos, nombres y utilidades compartidas entre el panel del anunciante y el admin.

export type Espacio = {
  codigo: string;
  nombre: string;
  descripcion: string;
  ubicacion: string;
  objetivo: 'prenda' | 'tienda' | 'proveedor' | 'lote' | 'imagen';
  precio_dia_gs: number;
  precio_exclusivo_dia_gs: number | null;
  cupo: number;
  cupo_por_categoria: boolean;
  max_items: number;
  permite_exclusivo: boolean;
  solo_profesional: boolean;
  para_externos: boolean;
  aprobacion_auto: boolean;
  cpm_gs: number | null;
  cpc_gs: number | null;
  ancho: number | null;
  alto: number | null;
  activo: boolean;
  orden: number;
};

export type EstadoAlta = 'pendiente' | 'aprobado' | 'rechazado' | 'suspendido';

export type Anunciante = {
  id: string;
  numero: number;
  perfil_id: string;
  tipo: TipoAnunciante;
  nombre: string;
  razon_social: string;
  ruc: string;
  representante: string;
  telefono: string;
  email: string;
  sitio_web: string;
  rubro: string;
  fact_razon_social: string;
  fact_ruc: string;
  fact_email: string;
  estado: EstadoAlta;
  motivo: string | null;
  creado_en: string;
  /** Aliados financieros (0067): autorización del ente regulador verificada por Pasamanos */
  entidad_financiera_id?: string | null;
  autorizacion_organismo?: string;
  autorizacion_numero?: string;
  autorizacion_vence?: string | null;
  autorizacion_verificada?: boolean;
};

export const TIPOS_FINANCIEROS = ['banco', 'cooperativa', 'aseguradora'];

export const MOTIVOS_DENUNCIA = [
  { id: 'enganoso', nombre: 'Es engañoso o el precio no es real' },
  { id: 'ilegal', nombre: 'Ofrece algo ilegal o prohibido' },
  { id: 'falsificacion', nombre: 'Es una falsificación o réplica' },
  { id: 'financiero', nombre: 'Promesa financiera dudosa o sin autorización' },
  { id: 'ofensivo', nombre: 'Es ofensivo o inapropiado' },
  { id: 'otro', nombre: 'Otro motivo' },
] as const;

export type Paquete = {
  id: string;
  nombre: string;
  descripcion: string;
  incluye: string[];
  dias: number;
  precio_desde_gs: number;
  para: 'todos' | 'externos' | 'financieros';
  activo: boolean;
  orden: number;
};

export type SolicitudPaquete = {
  id: string;
  numero: number;
  paquete_id: string | null;
  anunciante_id: string;
  desde: string | null;
  presupuesto_gs: number | null;
  mensaje: string;
  estado: 'pendiente' | 'en_conversacion' | 'cerrada' | 'descartada';
  nota_admin: string | null;
  creado_en: string;
};

export const ESTADOS_SOLICITUD: Record<SolicitudPaquete['estado'], { nombre: string; tono: 'alerta' | 'violeta' | 'ok' | 'gris' }> = {
  pendiente: { nombre: 'Recibida', tono: 'alerta' },
  en_conversacion: { nombre: 'En conversación', tono: 'violeta' },
  cerrada: { nombre: 'Acordada', tono: 'ok' },
  descartada: { nombre: 'Descartada', tono: 'gris' },
};

export type EstadoCampana =
  | 'borrador'
  | 'en_revision'
  | 'pendiente_pago'
  | 'programada'
  | 'activa'
  | 'pausada'
  | 'finalizada'
  | 'rechazada'
  | 'suspendida'
  | 'cancelada';

export type Campana = {
  id: string;
  numero: number;
  anunciante_id: string;
  nombre: string;
  espacio: string;
  objetivo: string;
  modalidad: string;
  duracion: Duracion;
  categoria: string | null;
  desde: string;
  hasta: string;
  dias: number;
  exclusivo: boolean;
  seg_categorias: string[];
  seg_departamentos: string[];
  seg_busquedas: string[];
  seg_horas: number[];
  seg_perfil: string;
  seg_canal: string;
  items: number;
  precio_dia_gs: number;
  subtotal_gs: number;
  plan_codigo: string | null;
  descuento_pct: number;
  descuento_gs: number;
  total_gs: number;
  estado: EstadoCampana;
  aprobacion: string;
  motivo: string | null;
  reserva_hasta: string | null;
  enviada_en: string | null;
  creado_en: string;
  // 0064
  pagada_en?: string | null;
  activada_en?: string | null;
  revision_denuncias?: boolean;
  finalizada_en?: string | null;
  renovada_de?: string | null;
};

export type PagoAds = {
  id: string;
  campana_id: string;
  anunciante_id: string;
  referencia: string;
  monto_gs: number;
  estado: 'comprobante_recibido' | 'acreditado' | 'rechazado' | 'anulado';
  comprobante_path: string | null;
  comprobante_en: string | null;
  referencia_banco: string | null;
  acreditado_en: string | null;
  recibo_numero: string | null;
  motivo: string | null;
};

export type ReembolsoAds = {
  id: string;
  referencia: string;
  campana_id: string;
  anunciante_id: string;
  monto_gs: number;
  motivo: string;
  estado: 'pendiente' | 'pagado' | 'anulado';
  operacion: string | null;
  resuelto_en: string | null;
  creado_en: string;
};

export const ESTADOS_PAGO_ADS: Record<PagoAds['estado'], { nombre: string; tono: 'ok' | 'alerta' | 'error' | 'gris' }> = {
  comprobante_recibido: { nombre: 'Verificando la transferencia', tono: 'alerta' },
  acreditado: { nombre: 'Pago acreditado', tono: 'ok' },
  rechazado: { nombre: 'Comprobante rechazado', tono: 'error' },
  anulado: { nombre: 'Anulado', tono: 'gris' },
};

export function referenciaAds(numero: number) {
  return 'AD-' + String(numero).padStart(6, '0');
}

export type Pieza = {
  id: string;
  campana_id: string;
  prenda_id: string | null;
  vendedor_id: string | null;
  proveedor_id: string | null;
  lote_id: string | null;
  imagen_path: string | null;
  imagen_movil_path: string | null;
  titulo: string;
  texto: string;
  enlace: string;
  orden: number;
};

export type Cotizacion = {
  espacio: string;
  duracion: Duracion;
  desde: string;
  hasta: string;
  dias: number;
  items: number;
  exclusivo: boolean;
  categoria: string | null;
  precio_dia_gs: number;
  subtotal_gs: number;
  plan: string;
  descuento_pct: number;
  descuento_gs: number;
  total_gs: number;
  libres: number;
  cupo: number;
  aprobacion_auto: boolean;
  avanzado: boolean;
  problemas: string[];
};

export const TIPOS_ANUNCIANTE = [
  { id: 'vendedor', nombre: 'Vendo en Pasamanos', externo: false },
  { id: 'mayorista', nombre: 'Proveedor mayorista de Pasamanos', externo: false },
  { id: 'comercio', nombre: 'Comercio', externo: true },
  { id: 'marca', nombre: 'Marca', externo: true },
  { id: 'banco', nombre: 'Banco', externo: true },
  { id: 'cooperativa', nombre: 'Cooperativa', externo: true },
  { id: 'aseguradora', nombre: 'Aseguradora', externo: true },
  { id: 'otro', nombre: 'Otro aliado', externo: true },
] as const;
export type TipoAnunciante = (typeof TIPOS_ANUNCIANTE)[number]['id'];

export function nombreTipo(t: string) {
  return TIPOS_ANUNCIANTE.find((x) => x.id === t)?.nombre ?? t;
}

export const ESTADOS_ANUNCIANTE: Record<EstadoAlta, { nombre: string; tono: 'ok' | 'alerta' | 'error' | 'gris' }> = {
  pendiente: { nombre: 'En revisión', tono: 'alerta' },
  aprobado: { nombre: 'Aprobado', tono: 'ok' },
  rechazado: { nombre: 'Para corregir', tono: 'error' },
  suspendido: { nombre: 'Suspendido', tono: 'error' },
};

export const ESTADOS_CAMPANA: Record<EstadoCampana, { nombre: string; tono: 'ok' | 'alerta' | 'error' | 'gris' | 'violeta' }> = {
  borrador: { nombre: 'Borrador', tono: 'gris' },
  en_revision: { nombre: 'En revisión', tono: 'alerta' },
  pendiente_pago: { nombre: 'Esperando el pago', tono: 'alerta' },
  programada: { nombre: 'Programada', tono: 'violeta' },
  activa: { nombre: 'Activa', tono: 'ok' },
  pausada: { nombre: 'Pausada', tono: 'gris' },
  finalizada: { nombre: 'Finalizada', tono: 'gris' },
  rechazada: { nombre: 'Para corregir', tono: 'error' },
  suspendida: { nombre: 'Suspendida', tono: 'error' },
  cancelada: { nombre: 'Cancelada', tono: 'gris' },
};

export const OBJETIVOS = [
  { id: 'visibilidad', nombre: 'Que me vean más' },
  { id: 'visitas', nombre: 'Más visitas a mis productos o tienda' },
  { id: 'ventas', nombre: 'Vender más' },
  { id: 'marca', nombre: 'Dar a conocer mi marca' },
] as const;

export const DURACIONES = [
  { id: '24h', nombre: '24 horas', dias: 1 },
  { id: '7d', nombre: '7 días', dias: 7 },
  { id: '15d', nombre: '15 días', dias: 15 },
  { id: '30d', nombre: '30 días', dias: 30 },
  { id: 'personalizada', nombre: 'Elegir fechas', dias: 0 },
] as const;
export type Duracion = (typeof DURACIONES)[number]['id'];

export const PERFILES_SEG = [
  { id: 'todos', nombre: 'Todos' },
  { id: 'compradores', nombre: 'Solo compradores' },
  { id: 'vendedores', nombre: 'Solo vendedores' },
];

export const CANALES_SEG = [
  { id: 'todos', nombre: 'Minorista y mayorista' },
  { id: 'minorista', nombre: 'Solo minorista' },
  { id: 'mayorista', nombre: 'Solo mayorista' },
];

/** Franjas horarias para elegir (hora de Paraguay). */
export const FRANJAS = [
  { id: 'manana', nombre: 'Mañana (6 a 12)', horas: [6, 7, 8, 9, 10, 11] },
  { id: 'tarde', nombre: 'Tarde (12 a 19)', horas: [12, 13, 14, 15, 16, 17, 18] },
  { id: 'noche', nombre: 'Noche (19 a 24)', horas: [19, 20, 21, 22, 23] },
  { id: 'madrugada', nombre: 'Madrugada (0 a 6)', horas: [0, 1, 2, 3, 4, 5] },
];

/** URL pública de una imagen del bucket `anuncios`. */
export function urlAnuncio(path: string | null | undefined): string {
  if (!path) return '/icons/placeholder.svg';
  if (path.startsWith('http')) return path;
  return `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/anuncios/${path}`;
}

/** Hoy en Paraguay, como 2026-12-13. */
export function hoyPy(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Asuncion' });
}

export function sumarDias(iso: string, n: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
