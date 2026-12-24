'use server';

import { revalidatePath } from 'next/cache';
import { crearClienteServidor } from '@/lib/supabase/server';

/** Con prenda_id descuenta stock; con titulo es un producto que no está cargado en Pasamanos */
export type ItemVenta = { prenda_id?: string; titulo?: string; cantidad: number; precio_gs: number; costo_gs?: number | null };
export type Credito = { cuotas: number; primerVence: string; frecuencia: string; entregaGs: number; entregaMedio: string };

function refrescar() {
  revalidatePath('/vender/caja', 'layout');
  revalidatePath('/vender/cobranzas');
  revalidatePath('/vender');
  revalidatePath('/vender/inventario');
  revalidatePath('/vender/prendas');
  revalidatePath('/vender/clientes', 'layout');
  revalidatePath('/');
}

export async function registrarVenta(d: {
  items: ItemVenta[];
  medioPago: string;
  clienteId: string | null;
  descuentoGs: number;
  canal: string;
  nota: string;
  credito?: Credito | null;
  empleadoId?: string | null;
}): Promise<{ id?: string; error?: string }> {
  const supabase = crearClienteServidor();
  const { data, error } = await supabase.rpc('registrar_venta_local', {
    p_items: d.items.map((i) => ({
      ...(i.prenda_id ? { prenda_id: i.prenda_id } : { titulo: i.titulo, costo_gs: i.costo_gs ?? null }),
      cantidad: Math.round(i.cantidad),
      precio_gs: Math.round(i.precio_gs),
    })),
    p_medio_pago: d.medioPago,
    p_cliente: d.clienteId,
    p_descuento_gs: Math.round(d.descuentoGs || 0),
    p_canal: d.canal,
    p_nota: d.nota.trim(),
    // Solo en ventas a crédito: sin la migración 0105 las ventas de contado siguen funcionando
    ...(d.credito && {
      p_cuotas: d.credito.cuotas,
      p_primer_vence: d.credito.primerVence,
      p_frecuencia: d.credito.frecuencia,
      p_entrega_gs: Math.round(d.credito.entregaGs || 0),
      p_entrega_medio: d.credito.entregaMedio,
    }),
  });
  // La venta ya está hecha: si esto falla, se puede elegir después en su detalle
  if (!error && d.empleadoId) await supabase.rpc('asignar_empleado_venta', { p_venta: data as string, p_empleado: d.empleadoId });
  refrescar();
  if (error) return { error: error.message };
  return { id: data as string };
}

/** Quién hizo la venta: suma o saca la comisión de su sueldo (0107) */
export async function asignarEmpleado(ventaId: string, empleadoId: string | null) {
  const { error } = await crearClienteServidor().rpc('asignar_empleado_venta', { p_venta: ventaId, p_empleado: empleadoId });
  revalidatePath('/vender', 'layout');
  return { error: error?.message };
}

export async function anularVenta(id: string) {
  const supabase = crearClienteServidor();
  const { error } = await supabase.rpc('anular_venta_local', { p_venta: id });
  refrescar();
  return { error: error?.message };
}

export async function abrirCaja(montoInicial: number) {
  const supabase = crearClienteServidor();
  const { error } = await supabase.rpc('abrir_caja', { p_monto_inicial_gs: Math.round(montoInicial || 0) });
  refrescar();
  return { error: error?.message };
}

export async function movimientoCaja(tipo: 'ingreso' | 'egreso', monto: number, concepto: string) {
  const supabase = crearClienteServidor();
  const { error } = await supabase.rpc('movimiento_caja', { p_tipo: tipo, p_monto_gs: Math.round(monto), p_concepto: concepto });
  refrescar();
  return { error: error?.message };
}

export async function cerrarCaja(contado: number, notas: string) {
  const supabase = crearClienteServidor();
  const { error } = await supabase.rpc('cerrar_caja', { p_efectivo_contado_gs: Math.round(contado), p_notas: notas });
  refrescar();
  return { error: error?.message };
}
