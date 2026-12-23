/**
 * Chat entre comprador y vendedor (0086): consultas antes de comprar + chat del pedido (0042).
 * El filtro de datos de contacto corre en la base (chat_tapar), así nadie lo puede saltear.
 */

export type RolChat = 'comprador' | 'vendedor' | 'pasamanos';

export type MensajeConsulta = {
  id: number;
  autor: string | null;
  rol: RolChat;
  texto: string;
  fotos: string[];
  tapado: boolean;
  creado_en: string;
};

export type DetalleConsulta = {
  id: string;
  rol: RolChat;
  estado: 'abierta' | 'vendida' | 'no_disponible' | 'vencida';
  prenda_id: string;
  titulo: string;
  precio_gs: number;
  talle: string;
  foto: string | null;
  prenda_estado: string;
  vendedor: string;
  comprador: string;
};

export type Conversacion = {
  tipo: 'consulta' | 'pedido';
  id: string;
  rol: 'comprador' | 'vendedor';
  titulo: string;
  foto: string | null;
  con_quien: string;
  ultimo_texto: string;
  ultimo_en: string;
  no_leidos: number;
  ruta: string;
  estado: string;
};

/** Lo que devuelven consulta_enviar y chat_pedido_enviar */
export type ResultadoEnvio = { id: number; tapado: boolean; intentos: number; aviso: number; tope: number; bloqueado?: boolean };

/** Atajos de un toque para el comprador (las consultas más comunes) */
export const ATAJOS_COMPRADOR = ['¿Sigue disponible?', '¿Me pasás las medidas?', '¿Tenés más fotos?', '¿Hacés envío a mi ciudad?'];
export const ATAJOS_VENDEDOR = ['¡Sí, está disponible!', 'Te paso las medidas:', 'Ahí te mando más fotos'];

export const FOTOS_POR_DIA = 3;

export const ESTADO_CONSULTA: Record<DetalleConsulta['estado'], string> = {
  abierta: '',
  vendida: 'Esta prenda ya se vendió. La conversación quedó cerrada.',
  no_disponible: 'Esta prenda ya no está publicada. La conversación quedó cerrada.',
  vencida: 'La conversación se cerró por falta de mensajes en 30 días.',
};

export const AVISO_FIJO =
  'Por tu seguridad, no compartas teléfonos, emails ni cuentas. Si pagás por fuera de Pasamanos perdés la protección: reclamo, devolución y puntos del Club.';

/** Mensaje para quien escribió datos de contacto (null si no corresponde) */
export function textoAviso(r: ResultadoEnvio): string | null {
  if (r.bloqueado) return 'Tu chat de consultas quedó bloqueado por compartir datos de contacto varias veces. Escribinos a info@pasamanos.com.py para revisarlo.';
  if (!r.tapado) return null;
  if (r.intentos >= r.aviso) {
    const quedan = Math.max(r.tope - r.intentos, 0);
    return `Tapamos datos de contacto otra vez (${r.intentos} de ${r.tope}). ${quedan <= 1 ? 'Una vez más y' : `Si llegás a ${r.tope},`} tu chat se bloquea. Hacé la compra dentro de Pasamanos para estar protegido.`;
  }
  return 'Tapamos datos de contacto de tu mensaje. En Pasamanos todo se coordina por este chat, así tu compra queda protegida.';
}

/** Hora corta para las burbujas: "14:05" hoy, "ayer 14:05", o "12/12 14:05" */
export function horaMensaje(iso: string) {
  const d = new Date(iso);
  const hoy = new Date();
  const hora = d.toLocaleTimeString('es-PY', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Asuncion' });
  const dia = (x: Date) => x.toLocaleDateString('es-PY', { timeZone: 'America/Asuncion' });
  if (dia(d) === dia(hoy)) return hora;
  const ayer = new Date(hoy.getTime() - 86400000);
  if (dia(d) === dia(ayer)) return `ayer ${hora}`;
  return `${d.toLocaleDateString('es-PY', { day: '2-digit', month: '2-digit', timeZone: 'America/Asuncion' })} ${hora}`;
}

/** Envíos que comprador y vendedor coordinan solos por el chat del pedido (0087) */
export const ENVIOS_LOCALES = ['moto_bolt', 'uber_envios', 'entrega_en_mano'];
export const esEnvioLocal = (metodo?: string | null) => !!metodo && ENVIOS_LOCALES.includes(metodo);

export type Lugar = { lat: number | null; lng: number | null; direccion?: string | null; barrio?: string | null; ciudad?: string | null; referencia?: string | null };
/** Lo que devuelve pedido_ubicaciones: el comprador ve el retiro, el vendedor la entrega, Pasamanos los dos */
export type Ubicaciones = { retiro?: Lugar; entrega?: Lugar; metodo: string; estado: string; rol: string };

export const linkMapa = (lat: number, lng: number) => `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;

/** Horas sin moverse antes de que Logística reciba el aviso (ajuste chat_horas_sin_acuerdo: 6 en la 0087, 2 desde la 0102) */
export const HORAS_SIN_ACUERDO = 2;

/** Lo que devuelve chat_pasos (0102): en qué paso está el chat guiado y a quién le toca */
export type PasoChat = {
  paso: 0 | 1 | 2 | 3 | 4 | 5 | 6;
  quien: 'comprador' | 'vendedor' | null;
  metodo: string;
  falta_retiro?: boolean;
  desde?: string;
};

/** Paso 1 del chat guiado: el vendedor elige con un toque cuándo está lista la prenda */
export const HORARIOS_RAPIDOS = ['Ahora', 'Hoy a la tarde', 'Mañana a la mañana'];

/** Paso 3: abre la app del envío (en el celular abre la app si está instalada) */
export const LINK_APP: Record<string, string> = {
  moto_bolt: 'https://bolt.eu/',
  uber_envios: 'https://m.uber.com/',
};
