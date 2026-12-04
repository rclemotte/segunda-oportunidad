'use server';

import { revalidatePath } from 'next/cache';
import { crearClienteServidor } from '@/lib/supabase/server';
import type { DatosFiscales } from '@/lib/facturacion';

function refrescar() {
  revalidatePath('/vender/facturacion');
  revalidatePath('/vender/facturas', 'layout');
  revalidatePath('/vender/caja', 'layout');
}

export async function guardarDatosFiscales(d: DatosFiscales): Promise<{ error?: string }> {
  const supabase = crearClienteServidor();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: 'Tenés que iniciar sesión' };
  const ruc = d.ruc.replace(/\s/g, '');
  if (!/^\d{3,10}-\d$/.test(ruc)) return { error: 'El RUC tiene que tener el formato 80012345-6' };
  const { error } = await supabase.from('datos_fiscales').upsert({
    vendedor_id: user.id,
    razon_social: d.razon_social.trim(),
    ruc,
    nombre_fantasia: d.nombre_fantasia.trim(),
    actividad: d.actividad.trim(),
    direccion: d.direccion.trim(),
    telefono: d.telefono.trim(),
    email: d.email.trim(),
    actualizado_en: new Date().toISOString(),
  });
  refrescar();
  return { error: error?.message };
}

export async function guardarTalonario(d: {
  id: string | null;
  sucursalId: string | null;
  tipo: string;
  timbrado: string;
  vigenciaDesde: string;
  vigenciaHasta: string;
  establecimiento: string;
  punto: string;
  numeroDesde: number;
  numeroHasta: number;
  proximo: number;
  activo: boolean;
}): Promise<{ error?: string }> {
  const supabase = crearClienteServidor();
  if (!/^\d{8}$/.test(d.timbrado.trim())) return { error: 'El timbrado tiene 8 números' };
  if (!/^\d{3}$/.test(d.establecimiento) || !/^\d{3}$/.test(d.punto)) return { error: 'Establecimiento y punto de expedición tienen 3 números (ej. 001)' };
  if (!d.vigenciaDesde || !d.vigenciaHasta) return { error: 'Completá la vigencia del timbrado' };
  const { error } = await supabase.rpc('guardar_talonario', {
    p_id: d.id,
    p_sucursal: d.sucursalId || null,
    p_tipo: d.tipo,
    p_timbrado: d.timbrado.trim(),
    p_vigencia_desde: d.vigenciaDesde,
    p_vigencia_hasta: d.vigenciaHasta,
    p_establecimiento: d.establecimiento,
    p_punto: d.punto,
    p_numero_desde: Math.round(d.numeroDesde),
    p_numero_hasta: Math.round(d.numeroHasta),
    p_proximo: Math.round(d.proximo),
    p_activo: d.activo,
  });
  refrescar();
  return { error: error?.message };
}

export async function emitirFactura(d: {
  ventaId: string;
  ruc: string;
  razonSocial: string;
  direccion: string;
  condicion: string;
}): Promise<{ id?: string; error?: string }> {
  const supabase = crearClienteServidor();
  const { data, error } = await supabase.rpc('emitir_factura', {
    p_venta: d.ventaId,
    p_cliente_ruc: d.ruc.replace(/\s/g, ''),
    p_cliente_razon_social: d.razonSocial,
    p_cliente_direccion: d.direccion,
    p_condicion: d.condicion,
  });
  refrescar();
  if (error) return { error: error.message };
  return { id: data as string };
}

export async function anularFactura(id: string, motivo: string) {
  const supabase = crearClienteServidor();
  const { error } = await supabase.rpc('anular_factura', { p_factura: id, p_motivo: motivo });
  refrescar();
  return { error: error?.message };
}
