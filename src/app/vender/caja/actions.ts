'use server';

import { revalidatePath } from 'next/cache';
import { crearClienteServidor } from '@/lib/supabase/server';

export type ItemVenta = { prenda_id: string; cantidad: number; precio_gs: number };

function refrescar() {
  revalidatePath('/vender/caja');
  revalidatePath('/vender/caja/ventas');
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
  sucursalId: string | null;
}): Promise<{ id?: string; error?: string }> {
  const supabase = crearClienteServidor();
  const { data, error } = await supabase.rpc('registrar_venta_local', {
    p_items: d.items.map((i) => ({ prenda_id: i.prenda_id, cantidad: Math.round(i.cantidad), precio_gs: Math.round(i.precio_gs) })),
    p_medio_pago: d.medioPago,
    p_cliente: d.clienteId,
    p_descuento_gs: Math.round(d.descuentoGs || 0),
    p_canal: d.canal,
    p_nota: d.nota.trim(),
    p_sucursal: d.sucursalId || null,
  });
  refrescar();
  if (error) return { error: error.message };
  return { id: data as string };
}

export async function anularVenta(id: string) {
  const supabase = crearClienteServidor();
  const { error } = await supabase.rpc('anular_venta_local', { p_venta: id });
  refrescar();
  return { error: error?.message };
}

export async function abrirCaja(montoInicial: number, sucursalId: string | null) {
  const supabase = crearClienteServidor();
  const { error } = await supabase.rpc('abrir_caja', { p_monto_inicial_gs: Math.round(montoInicial || 0), p_sucursal: sucursalId || null });
  refrescar();
  return { error: error?.message };
}

export async function movimientoCaja(tipo: 'ingreso' | 'egreso', monto: number, concepto: string, sucursalId: string | null) {
  const supabase = crearClienteServidor();
  const { error } = await supabase.rpc('movimiento_caja', { p_tipo: tipo, p_monto_gs: Math.round(monto), p_concepto: concepto, p_sucursal: sucursalId || null });
  refrescar();
  return { error: error?.message };
}

export async function cerrarCaja(contado: number, notas: string, sucursalId: string | null) {
  const supabase = crearClienteServidor();
  const { error } = await supabase.rpc('cerrar_caja', { p_efectivo_contado_gs: Math.round(contado), p_notas: notas, p_sucursal: sucursalId || null });
  refrescar();
  return { error: error?.message };
}
