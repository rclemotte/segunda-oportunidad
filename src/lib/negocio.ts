import type { SupabaseClient } from '@supabase/supabase-js';

/** Números del negocio completo: Pasamanos + lo que la tienda registra afuera (resumen_negocio, 0105) */
export type ResumenNegocio = {
  ventas_hoy: number;
  ventas_semana: number;
  ventas_mes: number;
  ventas_mes_anterior: number;
  cantidad_mes: number;
  canales: Record<string, number>;
  ganancia_mes: number;
  sin_costo_mes: number;
  vendidas_mes: number;
  stock: number;
  reservado: number;
  por_reponer: number;
  clientes: number;
  por_cobrar: number;
  vencido: number;
  cuotas_vencidas: number;
  cuotas_proximas: number;
  proximas_gs: number;
  deudores: number;
};

/** Lo que la tienda debe: a sus proveedores (0106) y en gastos */
export type ResumenPorPagar = { por_pagar: number; por_pagar_vencido: number; pagos_vencidos: number; pagos_proximos: number; pagos_proximos_gs: number;
  /** Gastos y sueldos sin pagar (0107) */
  gastos?: number; gastos_vencido?: number; gastos_vencidos?: number; gastos_proximos?: number; gastos_proximos_gs?: number };

/** Resultado de un período (finanzas_negocio, 0107) */
export type Finanzas = { ventas: number; cantidad: number; costo: number; sin_costo: number; comisiones: number; canales: Record<string, number>; gastos: number; por_categoria: Record<string, number>; meses: { mes: string; ventas: number; neta: number }[] };

/** null si la migración 0106 no corrió */
export async function cargarPorPagar(supabase: SupabaseClient): Promise<ResumenPorPagar | null> {
  const { data } = await supabase.rpc('resumen_por_pagar');
  return (data as ResumenPorPagar) ?? null;
}

/** null si la migración 0105 no corrió: el panel sigue andando sin esta parte */
export async function cargarResumen(supabase: SupabaseClient): Promise<ResumenNegocio | null> {
  const { data, error } = await supabase.rpc('resumen_negocio');
  if (error) console.error('resumen_negocio', error.message);
  return (data as ResumenNegocio) ?? null;
}

export type CuotaPendiente = {
  cuota_id: string;
  venta_id: string;
  venta_numero: number;
  cliente_id: string | null;
  cliente: string;
  telefono: string;
  numero: number;
  cuotas: number;
  vence_el: string;
  /** Días que faltan; negativo si ya venció */
  dias: number;
  monto_gs: number;
  saldo_gs: number;
  saldo_venta_gs: number;
  recordada_en: string | null;
};

/** Lo que hay que cobrar de una venta: todo lo vencido junto, o la próxima cuota */
export type Deuda = CuotaPendiente & { vencidas: number; toca_gs: number };

/** Una fila por venta a crédito, de la más atrasada a la más lejana. `cuotas` viene ordenado por vencimiento. */
export function agruparDeudas(cuotas: CuotaPendiente[]): Deuda[] {
  const porVenta = new Map<string, Deuda>();
  for (const c of cuotas) {
    const d = porVenta.get(c.venta_id);
    if (!d) porVenta.set(c.venta_id, { ...c, vencidas: c.dias < 0 ? 1 : 0, toca_gs: c.saldo_gs });
    else if (c.dias < 0) {
      d.vencidas += 1;
      d.toca_gs += c.saldo_gs;
    }
  }
  return Array.from(porVenta.values());
}
