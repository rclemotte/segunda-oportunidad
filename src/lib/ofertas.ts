export type Oferta = {
  id: string;
  prenda_id: string;
  comprador_id: string;
  vendedor_id: string;
  monto_gs: number;
  precio_publicado_gs: number;
  mensaje: string;
  estado: 'pendiente' | 'aceptada' | 'rechazada' | 'cancelada' | 'comprada';
  motivo_rechazo: string;
  vence_en: string;
  respondida_en: string | null;
  creado_en: string;
};

/** Estado que ve la gente: una oferta pendiente o aceptada que pasó su plazo está "vencida". */
export type EstadoOferta = Oferta['estado'] | 'vencida';

export function estadoOferta(o: Pick<Oferta, 'estado' | 'vence_en'>): EstadoOferta {
  if ((o.estado === 'pendiente' || o.estado === 'aceptada') && new Date(o.vence_en).getTime() <= Date.now()) return 'vencida';
  return o.estado;
}

export const ESTADOS_OFERTA: Record<EstadoOferta, { nombre: string; tono: 'ok' | 'alerta' | 'error' | 'violeta' | 'lima' | 'gris' }> = {
  pendiente: { nombre: 'Esperando respuesta', tono: 'alerta' },
  aceptada: { nombre: 'Aceptada', tono: 'ok' },
  rechazada: { nombre: 'Rechazada', tono: 'error' },
  cancelada: { nombre: 'Cancelada', tono: 'gris' },
  comprada: { nombre: 'Comprada', tono: 'violeta' },
  vencida: { nombre: 'Vencida', tono: 'gris' },
};

/** Oferta mínima: la mitad del precio (Gs. 5.000 como piso). Igual que en la base. */
export function minimoOferta(precio: number) {
  return Math.max(5000, Math.ceil(precio / 2));
}

export const MAX_OFERTAS_POR_PRENDA = 3;

/** "en 5 h", "en 35 min" */
export function tiempoRestante(iso: string) {
  const min = Math.max(0, Math.floor((new Date(iso).getTime() - Date.now()) / 60000));
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  return h === 1 ? '1 hora' : `${h} horas`;
}
