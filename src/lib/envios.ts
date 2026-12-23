/**
 * Envíos por transportadora (0039): estados, funciones del equipo y permisos.
 * La validación real está en el backend (tr_puede / tr_actualizar); esto solo decide qué botones mostrar.
 */

type Tono = 'ok' | 'alerta' | 'error' | 'violeta' | 'lima' | 'gris';

export const ESTADOS_ENVIO: Record<string, { nombre: string; tono: Tono; incidencia?: boolean }> = {
  preparando: { nombre: 'Preparando paquete', tono: 'gris' },
  solicitud_recibida: { nombre: 'Solicitud recibida', tono: 'lima' },
  retiro_programado: { nombre: 'Retiro programado', tono: 'violeta' },
  retiro_iniciado: { nombre: 'Retiro en camino', tono: 'violeta' },
  retirado: { nombre: 'Paquete retirado', tono: 'violeta' },
  en_agencia: { nombre: 'Recibido en agencia', tono: 'violeta' },
  en_transito: { nombre: 'En tránsito', tono: 'violeta' },
  en_agencia_destino: { nombre: 'En agencia de destino', tono: 'violeta' },
  disponible_retiro: { nombre: 'Disponible para retirar', tono: 'lima' },
  en_reparto: { nombre: 'En reparto', tono: 'lima' },
  entregado: { nombre: 'Entregado', tono: 'ok' },
  entrega_fallida: { nombre: 'Entrega fallida', tono: 'error', incidencia: true },
  retrasado: { nombre: 'Retrasado', tono: 'alerta', incidencia: true },
  extraviado: { nombre: 'Extraviado', tono: 'error', incidencia: true },
  danado: { nombre: 'Dañado', tono: 'error', incidencia: true },
  devuelto: { nombre: 'Devuelto', tono: 'alerta', incidencia: true },
  cancelado: { nombre: 'Cancelado', tono: 'gris' },
};

export function nombreEstadoEnvio(e: string | null | undefined) {
  return (e && ESTADOS_ENVIO[e]?.nombre) || e || '';
}

/** Orden normal del recorrido (para sugerir el próximo paso). */
export const RECORRIDO = [
  'solicitud_recibida',
  'retiro_programado',
  'retiro_iniciado',
  'retirado',
  'en_agencia',
  'en_transito',
  'en_agencia_destino',
  'disponible_retiro',
  'en_reparto',
  'entregado',
] as const;

export const INCIDENCIAS = ['entrega_fallida', 'retrasado', 'extraviado', 'danado', 'devuelto'] as const;

/** Bandejas del panel de la transportadora. */
export const BANDEJAS: { clave: string; nombre: string; estados: string[] }[] = [
  { clave: 'nuevas', nombre: 'Nuevas solicitudes', estados: ['solicitud_recibida'] },
  { clave: 'preparando', nombre: 'En preparación', estados: ['preparando'] },
  { clave: 'programados', nombre: 'Retiros programados', estados: ['retiro_programado', 'retiro_iniciado'] },
  { clave: 'retirados', nombre: 'Retirados', estados: ['retirado'] },
  { clave: 'agencia', nombre: 'En agencia', estados: ['en_agencia'] },
  { clave: 'transito', nombre: 'En tránsito', estados: ['en_transito', 'en_agencia_destino'] },
  { clave: 'disponibles', nombre: 'Para retirar en sucursal', estados: ['disponible_retiro'] },
  { clave: 'reparto', nombre: 'En reparto', estados: ['en_reparto'] },
  { clave: 'entregados', nombre: 'Entregados', estados: ['entregado'] },
  { clave: 'fallidos', nombre: 'Entregas fallidas', estados: ['entrega_fallida'] },
  { clave: 'retrasados', nombre: 'Retrasados', estados: ['retrasado'] },
  { clave: 'devoluciones', nombre: 'Devoluciones', estados: ['devuelto'] },
  { clave: 'incidencias', nombre: 'Incidencias', estados: ['extraviado', 'danado'] },
];

export const SUBROLES: Record<string, { nombre: string; detalle: string }> = {
  admin: { nombre: 'Administrador general', detalle: 'Todo, incluido sumar y quitar personas' },
  supervisor: { nombre: 'Supervisor', detalle: 'Todos los estados y la importación' },
  operador: { nombre: 'Operador logístico', detalle: 'Todos los estados y la importación' },
  retiros: { nombre: 'Encargado de retiros', detalle: 'Programar, iniciar y confirmar retiros' },
  sucursal: { nombre: 'Personal de sucursal', detalle: 'Recepción, tránsito, mostrador, guía y peso' },
  repartidor: { nombre: 'Repartidor', detalle: 'Reparto, entrega (foto o código) y entrega fallida' },
};

/** Espejo de tr_puede() para mostrar solo los botones permitidos. */
export function puedeEstado(subrol: string | null | undefined, estado: string): boolean {
  if (!subrol) return false;
  if (['admin', 'supervisor', 'operador', 'logistica'].includes(subrol)) return true;
  if (subrol === 'retiros') return ['retiro_programado', 'retiro_iniciado', 'retirado', 'retrasado', 'entrega_fallida'].includes(estado);
  if (subrol === 'sucursal')
    return ['retirado', 'en_agencia', 'en_transito', 'en_agencia_destino', 'disponible_retiro', 'entregado', 'entrega_fallida', 'retrasado', 'danado', 'devuelto'].includes(estado);
  if (subrol === 'repartidor') return ['en_reparto', 'entregado', 'entrega_fallida', 'retrasado'].includes(estado);
  return false;
}

export function puede(subrol: string | null | undefined, accion: 'guia' | 'paquete' | 'importar' | 'equipo'): boolean {
  if (!subrol) return false;
  if (subrol === 'admin' || subrol === 'logistica') return true;
  if (accion === 'equipo') return false;
  if (subrol === 'supervisor' || subrol === 'operador') return true;
  if (accion === 'guia') return subrol === 'sucursal';
  if (accion === 'paquete') return subrol === 'sucursal' || subrol === 'retiros';
  return false;
}

/** Siguiente paso habitual según la modalidad (sucursal no pasa por reparto, domicilio no queda "para retirar"). */
export function siguientes(estado: string, modalidad: string): string[] {
  const camino = RECORRIDO.filter((e) => (modalidad === 'sucursal' ? e !== 'en_reparto' : e !== 'disponible_retiro'));
  const i = camino.indexOf(estado as (typeof RECORRIDO)[number]);
  if (i >= 0) return camino.slice(i + 1);
  // Desde una incidencia se puede volver al recorrido
  return camino.filter((e) => e !== 'solicitud_recibida');
}

export type Remitente = {
  nombre?: string | null;
  telefono?: string | null;
  ciudad?: string | null;
  departamento?: string | null;
  barrio?: string | null;
  direccion?: string | null;
  numero?: string | null;
  referencia?: string | null;
  lat?: number | null;
  lng?: number | null;
  mapa?: string | null;
  horarios?: string | null;
  instrucciones?: string | null;
  agencia?: string | null;
};

export type Destinatario = {
  nombre?: string | null;
  ci?: string | null;
  telefono?: string | null;
  ciudad?: string | null;
  departamento?: string | null;
  barrio?: string | null;
  direccion?: string | null;
  referencia?: string | null;
  mapa?: string | null;
  horarios?: string | null;
  sucursal?: string | null;
  sucursal_id?: string | null;
  sucursal_direccion?: string | null;
};

export type EventoEnvio = {
  estado: string | null;
  tipo: string;
  actor_rol: string;
  origen: string;
  nota: string | null;
  evidencia: string[];
  creado_en: string;
};

export type EnvioPanel = {
  id: string;
  codigo: string;
  tipo: 'ida' | 'devolucion';
  estado: string;
  estado_desde: string;
  modalidad: 'domicilio' | 'sucursal';
  guia: string | null;
  retiro_para: string | null;
  paquete_listo_en: string | null;
  creado_en: string;
  entregado_en: string | null;
  pedido_numero: number;
  pedido_id?: string;
  /** 0040: incidencias abiertas del pedido */
  incidencias?: { id: string; numero: number; tipo: string; estado: string; descripcion: string; creado_en: string }[];
  paquete: {
    cantidad_paquetes: number;
    cantidad_prendas: number;
    categoria: string;
    peso_estimado_kg: number | null;
    peso_confirmado_kg: number | null;
    dimensiones_estimadas: string | null;
    dimensiones_confirmadas: string | null;
    valor_declarado_gs: number;
    tarifa_gs: number;
    a_cotizar: boolean;
    fotos: string[];
    observaciones: string | null;
  };
  remitente: Remitente;
  destinatario: Destinatario;
  eventos: EventoEnvio[];
};

/** Lat/lng de un link de Google Maps (?q=lat,lng, @lat,lng o ll=lat,lng). */
export function coordsDeLink(link: string | null | undefined): { lat: number; lng: number } | null {
  if (!link) return null;
  const m = link.match(/(?:q=|@|ll=|query=)(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/);
  if (!m) return null;
  const lat = Number(m[1]);
  const lng = Number(m[2]);
  return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
}

export function linkMapa(lat: number, lng: number) {
  return `https://maps.google.com/?q=${lat.toFixed(6)},${lng.toFixed(6)}`;
}

/** Fecha corta "vie 12/12" para un día (yyyy-mm-dd), sin corrimiento de zona. */
export function diaCorto(iso: string | null | undefined) {
  if (!iso) return '';
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  const f = new Date(Date.UTC(y, m - 1, d, 12));
  return f.toLocaleDateString('es-PY', { weekday: 'short', day: '2-digit', month: '2-digit', timeZone: 'UTC' });
}

/** Incidencias (0040). `partes`: tipos que pueden reportar vendedor y comprador. */
export const TIPOS_INCIDENCIA: Record<string, { nombre: string; suspende?: boolean; partes?: boolean }> = {
  vendedor_ausente: { nombre: 'Vendedor ausente' },
  comprador_ausente: { nombre: 'Comprador ausente' },
  direccion_incorrecta: { nombre: 'Dirección incorrecta', partes: true },
  paquete_no_preparado: { nombre: 'Paquete no preparado' },
  entrega_fallida: { nombre: 'Entrega fallida' },
  danado: { nombre: 'Paquete dañado', suspende: true, partes: true },
  extravio: { nombre: 'Extravío', suspende: true },
  sustraccion: { nombre: 'Presunta sustracción', suspende: true },
  retraso: { nombre: 'Retraso', partes: true },
  diferencia_peso: { nombre: 'Diferencia de peso' },
  diferencia_tarifa: { nombre: 'Diferencia de tarifa' },
  devuelto: { nombre: 'Devuelto al remitente' },
  otro: { nombre: 'Otro', partes: true },
};

export const ESTADOS_INCIDENCIA: Record<string, { nombre: string; tono: Tono }> = {
  abierta: { nombre: 'Abierta', tono: 'error' },
  en_gestion: { nombre: 'En gestión', tono: 'alerta' },
  resuelta: { nombre: 'Resuelta', tono: 'ok' },
  descartada: { nombre: 'Descartada', tono: 'gris' },
};

export type Incidencia = {
  id: string;
  numero: number;
  tipo: string;
  estado: string;
  descripcion: string;
  monto_afectado_gs: number;
  suspende_liquidacion: boolean;
  creado_en: string;
  resolucion: string | null;
  incidencia_eventos: { actor_rol: string; texto: string; evidencias: string[]; creado_en: string }[];
};

export const COSTO_A_CARGO: Record<string, string> = {
  comprador: 'El comprador',
  vendedor: 'El vendedor',
  pasamanos: 'Pasamanos',
  transportadora: 'La transportadora',
};

export function nombreActor(rol: string) {
  if (rol.startsWith('transportadora')) return 'Transportadora';
  return { admin: 'Pasamanos', logistica: 'Logística Pasamanos', vendedor: 'Vendedor', comprador: 'Comprador', sistema: 'Sistema' }[rol] ?? rol;
}
