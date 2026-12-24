'use server';

import { revalidatePath } from 'next/cache';
import { crearClienteServidor } from '@/lib/supabase/server';

/** Un renglón: producto que ya existe (prenda_id) o producto nuevo (una fila por talle y color) */
export type RenglonCompra = {
  prenda_id?: string;
  modelo?: string;
  titulo?: string;
  categoria?: string;
  tipo?: string;
  genero?: string;
  marca?: string;
  talle?: string;
  color?: string;
  sku?: string;
  cantidad: number;
  costo_gs: number;
  precio_gs?: number | null;
};

function refrescar() {
  revalidatePath('/vender', 'layout');
  revalidatePath('/');
}

export async function registrarCompra(d: {
  items: RenglonCompra[];
  proveedorId: string | null;
  fecha: string;
  pagoGs: number;
  medio: string;
  deCaja: boolean;
  vence: string | null;
  factura: string;
  nota: string;
}): Promise<{ id?: string; error?: string }> {
  const supabase = crearClienteServidor();
  const { data, error } = await supabase.rpc('registrar_compra', {
    p_items: d.items,
    p_proveedor: d.proveedorId,
    p_fecha: d.fecha,
    p_pago_gs: Math.round(d.pagoGs || 0),
    p_medio_pago: d.medio,
    p_de_caja: d.deCaja,
    p_vence: d.vence || null,
    p_factura: d.factura,
    p_nota: d.nota,
  });
  refrescar();
  return error ? { error: error.message } : { id: data as string };
}

export async function pagarCompra(id: string, monto: number, medio: string, deCaja: boolean) {
  const { error } = await crearClienteServidor().rpc('registrar_pago_compra', { p_compra: id, p_monto_gs: Math.round(monto), p_medio_pago: medio, p_de_caja: deCaja });
  refrescar();
  return { error: error?.message };
}

export async function anularPagoCompra(id: string) {
  const { error } = await crearClienteServidor().rpc('anular_pago_compra', { p_pago: id });
  refrescar();
  return { error: error?.message };
}

export async function anularCompra(id: string) {
  const { error } = await crearClienteServidor().rpc('anular_compra', { p_compra: id });
  refrescar();
  return { error: error?.message };
}

export async function guardarProveedor(id: string | null, d: { nombre: string; telefono: string; ruc: string; notas: string }): Promise<{ id?: string; error?: string }> {
  const supabase = crearClienteServidor();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: 'Tu sesión expiró.' };
  const fila = { nombre: d.nombre.trim().slice(0, 80), telefono: d.telefono.trim().slice(0, 30), ruc: d.ruc.trim().slice(0, 20), notas: d.notas.trim().slice(0, 1000) };
  if (!fila.nombre) return { error: 'Escribí el nombre del proveedor.' };
  const r = id
    ? await supabase.from('proveedores_tienda').update(fila).eq('id', id).select('id').single()
    : await supabase.from('proveedores_tienda').insert({ ...fila, vendedor_id: user.id }).select('id').single();
  if (r.error) return { error: r.error.message.includes('row-level security') ? 'Los proveedores son parte del plan Profesional.' : r.error.message };
  refrescar();
  return { id: r.data.id };
}
