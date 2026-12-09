// Faltas de vendedores (0030): 1 amonestación, 2 suspensión temporal, 3 suspensión definitiva.

export type Falta = {
  id: string;
  vendedor_id: string;
  pedido_id: string | null;
  motivo: 'sin_stock' | 'otro';
  nota: string;
  sancion: 'amonestacion' | 'suspension_temporal' | 'suspension_definitiva';
  suspendido_hasta: string | null;
  creado_en: string;
  anulada_en: string | null;
  anulada_motivo: string;
};

export const NOMBRE_SANCION: Record<Falta['sancion'], string> = {
  amonestacion: 'Amonestación',
  suspension_temporal: 'Suspensión temporal',
  suspension_definitiva: 'Suspensión definitiva',
};

export const NOMBRE_MOTIVO: Record<Falta['motivo'], string> = {
  sin_stock: 'Publicó algo que ya no tenía',
  otro: 'Otro motivo',
};

/** Estado de la cuenta según las columnas de vendedores (0030). */
export function estadoSuspension(v: { suspendido_hasta?: string | null; suspension_definitiva?: boolean | null }, ahora = Date.now()) {
  if (v.suspension_definitiva) return { suspendido: true, definitiva: true, hasta: null as string | null };
  if (v.suspendido_hasta && new Date(v.suspendido_hasta).getTime() > ahora) return { suspendido: true, definitiva: false, hasta: v.suspendido_hasta };
  return { suspendido: false, definitiva: false, hasta: null as string | null };
}
