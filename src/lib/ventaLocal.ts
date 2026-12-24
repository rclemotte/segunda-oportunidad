import { gs } from './format';

// Constantes del punto de venta (mismos valores que los checks de 0012_punto_de_venta.sql y 0105)
export const MEDIOS_PAGO = [
  { v: 'efectivo', label: 'Efectivo' },
  { v: 'transferencia', label: 'Transferencia' },
  { v: 'tarjeta', label: 'Tarjeta' },
  { v: 'qr', label: 'QR / billetera' },
  { v: 'otro', label: 'Otro' },
] as const;

export const CANALES = [
  { v: 'local', label: 'Local físico' },
  { v: 'pasamanos', label: 'Pasamanos' },
  { v: 'instagram', label: 'Instagram' },
  { v: 'whatsapp', label: 'WhatsApp' },
  { v: 'facebook', label: 'Facebook' },
  { v: 'otro', label: 'Otro canal' },
] as const;

export const FRECUENCIAS = [
  { v: 'semanal', label: 'Cada semana' },
  { v: 'quincenal', label: 'Cada 15 días' },
  { v: 'mensual', label: 'Cada mes' },
] as const;
export type Frecuencia = (typeof FRECUENCIAS)[number]['v'];

export function nombreMedio(v: string) {
  if (v === 'credito') return 'Crédito (cuotas)';
  return MEDIOS_PAGO.find((m) => m.v === v)?.label ?? v;
}

export function nombreCanal(v: string) {
  return CANALES.find((c) => c.v === v)?.label ?? v;
}

/** Fecha de hoy en Paraguay (AAAA-MM-DD), más los días indicados */
export function hoyPy(masDias = 0) {
  const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Asuncion', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const d = new Date(`${hoy}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + masDias);
  return d.toISOString().slice(0, 10);
}

/** El plan de cuotas que va a crear la base: misma cuenta que registrar_venta_local (0105) */
export function planDeCuotas(saldo: number, cuotas: number, primera: string, frecuencia: Frecuencia) {
  if (saldo <= 0 || cuotas < 1 || !/^\d{4}-\d{2}-\d{2}$/.test(primera)) return [];
  const pareja = Math.floor(saldo / cuotas);
  const base = pareja >= 1000 ? Math.floor(pareja / 1000) * 1000 : pareja;
  return Array.from({ length: cuotas }, (_, i) => {
    const d = new Date(`${primera}T12:00:00Z`);
    if (frecuencia === 'mensual') {
      const dia = d.getUTCDate();
      d.setUTCDate(1);
      d.setUTCMonth(d.getUTCMonth() + i);
      // 31 de enero + 1 mes = último día de febrero
      const ultimo = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
      d.setUTCDate(Math.min(dia, ultimo));
    } else d.setUTCDate(d.getUTCDate() + i * (frecuencia === 'semanal' ? 7 : 15));
    return { numero: i + 1, vence: d.toISOString().slice(0, 10), monto: i < cuotas - 1 ? base : saldo - base * (cuotas - 1) };
  });
}

/** "3 ene" */
export function diaMes(fecha: string) {
  return new Date(`${fecha}T12:00:00Z`).toLocaleDateString('es-PY', { day: 'numeric', month: 'short', timeZone: 'UTC' });
}

/** "vence en 3 días", "vence hoy", "venció hace 2 días" */
export function cuandoVence(dias: number) {
  if (dias === 0) return 'vence hoy';
  if (dias === 1) return 'vence mañana';
  if (dias > 1) return `vence en ${dias} días`;
  return dias === -1 ? 'venció ayer' : `venció hace ${-dias} días`;
}

/** Recordatorio de cuota para WhatsApp */
export function textoRecordatorio(d: { cliente: string; tienda: string; monto: number; numero: number; cuotas: number; vence: string; dias: number; vencidas: number }) {
  const saludo = `Hola ${d.cliente.trim().split(' ')[0]}, te escribimos de ${d.tienda}.`;
  if (d.vencidas > 1) return `${saludo} Te recordamos que tenés ${d.vencidas} cuotas vencidas por ${gs(d.monto)}. ¿Cuándo te queda bien pagarlas? ¡Gracias!`;
  const cuota = d.cuotas > 1 ? `tu cuota ${d.numero} de ${d.cuotas}` : 'tu pago';
  const cuando = d.dias < 0 ? `venció el ${diaMes(d.vence)}` : d.dias === 0 ? 'vence hoy' : `vence el ${diaMes(d.vence)}`;
  return `${saludo} Te recordamos que ${cuota} de ${gs(d.monto)} ${cuando}. ¡Gracias!`;
}
