/** Estados de liquidación de una venta (0041). */
export const ESTADOS_LIQ: Record<string, { nombre: string; tono: 'gris' | 'alerta' | 'error' | 'ok' | 'violeta' | 'lima'; orden: number }> = {
  retenida: { nombre: 'Retenida', tono: 'gris', orden: 1 },
  en_revision: { nombre: 'En revisión', tono: 'violeta', orden: 2 },
  reclamo: { nombre: 'En reclamo', tono: 'alerta', orden: 3 },
  suspendida: { nombre: 'Suspendida', tono: 'error', orden: 4 },
  pendiente_acreditacion: { nombre: 'Entregado — pendiente de acreditación', tono: 'alerta', orden: 4.5 },
  autorizada: { nombre: 'Autorizada', tono: 'lima', orden: 5 },
  acreditada: { nombre: 'Acreditada', tono: 'ok', orden: 6 },
  anulada: { nombre: 'Anulada', tono: 'gris', orden: 7 },
};

export type VentaLiq = {
  pedido_id: string;
  compra_numero: number;
  creado_en: string;
  entregado_en: string | null;
  vendedor_id: string;
  vendedor: string;
  subtotal_gs: number;
  comision_gs: number;
  prendas: string | null;
  estado: string;
  monto: number;
  detalle: string;
};
