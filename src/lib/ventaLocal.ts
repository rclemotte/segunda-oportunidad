// Constantes del punto de venta (mismos valores que los checks de 0012_punto_de_venta.sql)
export const MEDIOS_PAGO = [
  { v: 'efectivo', label: 'Efectivo' },
  { v: 'transferencia', label: 'Transferencia' },
  { v: 'tarjeta', label: 'Tarjeta' },
  { v: 'qr', label: 'QR / billetera' },
  { v: 'otro', label: 'Otro' },
] as const;

export const CANALES = [
  { v: 'local', label: 'En el local' },
  { v: 'instagram', label: 'Instagram' },
  { v: 'whatsapp', label: 'WhatsApp' },
  { v: 'otro', label: 'Otro' },
] as const;

export function nombreMedio(v: string) {
  return MEDIOS_PAGO.find((m) => m.v === v)?.label ?? v;
}

export function nombreCanal(v: string) {
  return CANALES.find((c) => c.v === v)?.label ?? v;
}
