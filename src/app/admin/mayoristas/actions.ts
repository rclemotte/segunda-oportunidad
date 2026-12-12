'use server';

import { revalidatePath } from 'next/cache';
import { requerirAdmin, requerirLogistica } from '@/lib/sesion';
import { PARAMS_PRECIO_LOTES } from '@/lib/lotes';

export type DatosProducto = {
  id?: string;
  titulo: string;
  descripcion: string;
  categoria: string;
  talles: string[];
  fotos: string[];
  precioMayoristaGs: number;
  precioSugeridoGs: number;
  stock: number;
  activo: boolean;
  proveedorId: string | null;
  costoProveedorGs: number | null;
};

function refrescar() {
  revalidatePath('/admin/mayoristas', 'layout');
  revalidatePath('/mayoristas', 'layout');
}

export async function guardarProductoMayorista(d: DatosProducto): Promise<{ id?: string; error?: string }> {
  const { supabase } = await requerirAdmin();
  const fila = {
    titulo: d.titulo.trim(),
    descripcion: d.descripcion.trim(),
    categoria: d.categoria,
    talles: d.talles.map((t) => t.trim()).filter(Boolean),
    fotos: d.fotos,
    precio_mayorista_gs: Math.round(d.precioMayoristaGs),
    precio_sugerido_gs: Math.round(d.precioSugeridoGs),
    stock: Math.max(0, Math.round(d.stock)),
    activo: d.activo,
  };
  const r = d.id
    ? await supabase.from('productos_mayoristas').update(fila).eq('id', d.id).select('id').single()
    : await supabase.from('productos_mayoristas').insert(fila).select('id').single();
  if (r.error) return { error: r.error.message };
  const id = r.data.id as string;
  const c = await supabase
    .from('productos_mayoristas_costos')
    .upsert({ producto_id: id, proveedor_id: d.proveedorId || null, costo_proveedor_gs: d.costoProveedorGs });
  refrescar();
  if (c.error) return { id, error: 'Se guardó el producto, pero no el costo: ' + c.error.message };
  return { id };
}

export async function alternarProductoMayorista(id: string, activo: string) {
  const { supabase } = await requerirAdmin();
  const { error } = await supabase.from('productos_mayoristas').update({ activo: activo === 'si' }).eq('id', id);
  refrescar();
  return { error: error?.message };
}

export async function guardarProveedor(form: FormData) {
  const { supabase } = await requerirAdmin();
  const nombre = String(form.get('nombre') ?? '').trim();
  if (!nombre) return;
  await supabase.from('proveedores').insert({
    nombre,
    contacto: String(form.get('contacto') ?? '').trim(),
    consignacion: form.get('consignacion') === 'on',
  });
  refrescar();
}

export async function guardarEnvioMayorista(form: FormData) {
  const { supabase } = await requerirAdmin();
  const valor = Math.max(0, Math.round(Number(String(form.get('envio') ?? '').replace(/\D/g, '')) || 0));
  await supabase.from('ajustes').upsert({ clave: 'mayoristas_envio_gs', valor });
  refrescar();
}

export async function avanzarPedidoMayorista(id: string, estado: string, motivo?: string) {
  const { supabase } = await requerirLogistica();
  const { error } = await supabase.rpc('avanzar_pedido_mayorista', { p_pedido: id, p_estado: estado, p_motivo: motivo ?? null });
  refrescar();
  return { error: error?.message };
}

// ── Remates y liquidaciones (0048) ─────────────────────────────
export async function revisarProveedor(id: string, estado: string, motivo?: string) {
  const { supabase } = await requerirAdmin();
  const { error } = await supabase.rpc('revisar_proveedor', { p_id: id, p_estado: estado, p_motivo: motivo ?? null });
  refrescar();
  return { error: error?.message };
}

export async function revisarLote(id: string, estado: string, motivo?: string) {
  const { supabase } = await requerirAdmin();
  const { error } = await supabase.rpc('revisar_lote', { p_lote: id, p_estado: estado, p_motivo: motivo ?? null });
  refrescar();
  return { error: error?.message };
}

export async function guardarPreciosLotes(form: FormData) {
  const { supabase } = await requerirAdmin();
  const filas = PARAMS_PRECIO_LOTES.map(({ clave }) => {
    const t = String(form.get(clave) ?? '').trim();
    const valor = clave.endsWith('_pct') ? Number(t.replace(',', '.')) : Number(t.replace(/\D/g, ''));
    return { clave, valor: Number.isFinite(valor) ? Math.max(0, Math.min(valor, clave.endsWith('_pct') ? 90 : 100000000)) : 0 };
  });
  await supabase.from('ajustes').upsert(filas);
  refrescar();
}

// ── Pedidos de lotes (0049) ───────────────────────────────────
export async function validarPagoLote(id: string, aprobar: string, motivo?: string) {
  const { supabase } = await requerirAdmin();
  const { error } = await supabase.rpc('validar_pago_lote', { p_pedido: id, p_aprobar: aprobar === 'si', p_motivo: motivo ?? null });
  refrescar();
  return { error: error?.message };
}

export async function cotizarEnvioLote(id: string, monto: string) {
  const { supabase } = await requerirLogistica();
  const valor = Number(String(monto ?? '').replace(/\D/g, ''));
  if (!monto || !Number.isFinite(valor)) return { error: 'Poné el costo del envío en guaraníes.' };
  const { error } = await supabase.rpc('cotizar_envio_lote', { p_pedido: id, p_envio_gs: valor });
  refrescar();
  return { error: error?.message };
}

export async function cancelarPedidoLoteAdmin(id: string, motivo?: string) {
  const { supabase } = await requerirAdmin();
  const { error } = await supabase.rpc('cancelar_pedido_lote', { p_pedido: id, p_motivo: motivo ?? null });
  refrescar();
  return { error: error?.message };
}

export async function marcarReintegrado(id: string, nota?: string) {
  const { supabase } = await requerirAdmin();
  const { error } = await supabase.rpc('marcar_reintegrado', { p_pedido: id, p_nota: nota ?? null });
  refrescar();
  return { error: error?.message };
}

export async function pagarProveedorLotes(proveedorId: string, referencia?: string) {
  const { supabase } = await requerirAdmin();
  const { error } = await supabase.rpc('pagar_proveedor_lotes', { p_proveedor: proveedorId, p_referencia: referencia ?? '' });
  refrescar();
  return { error: error?.message };
}

export async function resolverPagoProveedor(pedidoId: string, pagar: string, nota?: string) {
  const { supabase } = await requerirAdmin();
  const { error } = await supabase.rpc('resolver_pago_proveedor', { p_pedido: pedidoId, p_pagar: pagar === 'si', p_nota: nota ?? null });
  refrescar();
  return { error: error?.message };
}

export async function resolverReclamoLote(d: {
  id: string; estado: string; resolucion: string; pago: string; descuento: number; compensacion: number; cancelar: boolean;
}) {
  const { supabase } = await requerirAdmin();
  const { error } = await supabase.rpc('resolver_reclamo_lote', {
    p_incidencia: d.id, p_estado: d.estado, p_resolucion: d.resolucion, p_pago: d.pago || null,
    p_descuento: d.descuento || 0, p_compensacion: d.compensacion || 0, p_cancelar: d.cancelar,
  });
  refrescar();
  return { error: error?.message };
}

export async function resolverDiferenciaLote(id: string, resolucion?: string) {
  const { supabase } = await requerirAdmin();
  const { error } = await supabase.rpc('resolver_diferencia_lote', { p_id: id, p_resolucion: resolucion ?? '' });
  refrescar();
  return { error: error?.message };
}

export async function ajustarStockLote(lote: string, item: string, cantidad: string, motivo?: string) {
  const { supabase } = await requerirAdmin();
  const n = Number(String(cantidad).replace(/\D/g, ''));
  const { error } = await supabase.rpc('lote_ajustar_stock', { p_lote: lote, p_item: item || null, p_cantidad: n, p_motivo: motivo ?? '' });
  refrescar();
  return { error: error?.message };
}
