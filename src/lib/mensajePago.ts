import { gs } from '@/lib/format';

/** WhatsApp al vendedor cuando se le transfiere: agradece y detalla el pago. El comprobante se adjunta a mano después. */
export function mensajePago(d: {
  nombre: string | null;
  alias: string;
  monto: number;
  banco?: string | null;
  referencia?: string | null;
  ventas?: { compra_numero: number; prendas: string | null; monto: number }[];
}) {
  const nombre = d.nombre?.trim().split(/\s+/)[0] || d.alias;
  const ventas = d.ventas ?? [];
  return [
    `¡Hola ${nombre}! Te escribimos de Pasamanos 💜`,
    `¡Gracias por vender con nosotros! Ya te transferimos *${gs(d.monto)}*${d.banco ? ` a tu cuenta de ${d.banco}` : ''} por ${ventas.length === 1 ? 'tu venta entregada' : 'tus ventas entregadas'}.`,
    ventas.map((v) => `• Compra #${v.compra_numero}${v.prendas ? ` (${v.prendas})` : ''}: ${gs(v.monto)}`).join('\n'),
    d.referencia ? `Número de operación: ${d.referencia}` : '',
    'A continuación te enviamos el comprobante. ¡Esperamos que sigas vendiendo mucho más!',
  ]
    .filter(Boolean)
    .join('\n\n');
}
