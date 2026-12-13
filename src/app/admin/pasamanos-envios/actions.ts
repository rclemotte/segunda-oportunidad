'use server';

import { revalidatePath } from 'next/cache';
import { requerirAdmin } from '@/lib/sesion';
import { parseGs } from '@/lib/format';

function refrescar() {
  revalidatePath('/admin/pasamanos-envios', 'layout');
  revalidatePath('/envios', 'layout');
}

export async function revisarComercio(id: string, estado: string, motivo?: string) {
  const { supabase } = await requerirAdmin();
  const { error } = await supabase.rpc('pe_revisar_comercio', { p_id: id, p_estado: estado, p_motivo: motivo ?? null });
  refrescar();
  return { error: error?.message };
}

export async function revisarConductor(id: string, estado: string, motivo?: string) {
  const { supabase } = await requerirAdmin();
  const { error } = await supabase.rpc('pe_revisar_conductor', { p_conductor: id, p_estado: estado, p_motivo: motivo ?? null, p_nivel: null });
  refrescar();
  return { error: error?.message };
}

export async function revisarDocumento(id: string, estado: string, motivo?: string) {
  const { supabase } = await requerirAdmin();
  const { error } = await supabase.rpc('pe_revisar_documento', { p_doc: id, p_estado: estado, p_motivo: motivo ?? null, p_vence: null });
  refrescar();
  return { error: error?.message };
}

export async function revisarVehiculo(id: string, estado: string, motivo?: string) {
  const { supabase } = await requerirAdmin();
  const { error } = await supabase.rpc('pe_revisar_vehiculo', { p_vehiculo: id, p_estado: estado, p_motivo: motivo ?? null, p_valor_max: null });
  refrescar();
  return { error: error?.message };
}

/** Tope de valor propio del vehículo (vacío o 0 = sin tope propio). */
export async function topeVehiculo(id: string, estado: string, monto?: string) {
  const { supabase } = await requerirAdmin();
  const valor = parseGs(monto ?? '');
  const { error } = await supabase.rpc('pe_revisar_vehiculo', { p_vehiculo: id, p_estado: estado, p_motivo: null, p_valor_max: valor > 0 ? valor : 0 });
  refrescar();
  return { error: error?.message };
}

export async function cambiarNivel(formData: FormData) {
  const { supabase } = await requerirAdmin();
  const { error } = await supabase.rpc('pe_cambiar_nivel', { p_conductor: String(formData.get('conductor')), p_nivel: String(formData.get('nivel')) });
  refrescar();
  if (error) throw new Error(error.message);
}

export async function guardarParametros(p: Record<string, unknown>) {
  const { supabase } = await requerirAdmin();
  const { error } = await supabase.rpc('pe_guardar_parametros', { p });
  refrescar();
  return { error: error?.message };
}

export async function revisarPagoEnvio(id: string, estado: string, texto?: string) {
  const { supabase } = await requerirAdmin();
  const { error } = await supabase.rpc('pe_revisar_pago', {
    p_pago: id,
    p_estado: estado,
    p_referencia_banco: estado === 'acreditado' ? texto ?? '' : null,
    p_motivo: estado === 'acreditado' ? null : texto ?? '',
  });
  refrescar();
  return { error: error?.message };
}

export async function marcarReembolso(id: string, referencia?: string) {
  const { supabase } = await requerirAdmin();
  const { error } = await supabase.rpc('pe_marcar_reembolso', { p_envio: id, p_referencia: referencia ?? '' });
  refrescar();
  return { error: error?.message };
}

export async function cancelarEnvioAdmin(id: string, motivo?: string) {
  const { supabase } = await requerirAdmin();
  const { error } = await supabase.rpc('pe_cancelar_envio', { p_envio: id, p_motivo: motivo ?? '' });
  refrescar();
  return { error: error?.message };
}

export async function guardarTarifas(tramos: { hasta_km: number; precio_gs: number }[], categorias: { id: string; habilitada: boolean }[]) {
  const { supabase } = await requerirAdmin();
  const { error } = await supabase.rpc('pe_guardar_tarifas', { p_tramos: tramos, p_categorias: categorias });
  refrescar();
  return { error: error?.message };
}

// ── Rutas (0060) ──

export async function armarRutas(fecha: string, bloque: string) {
  const { supabase } = await requerirAdmin();
  const { data, error } = await supabase.rpc('pe_armar_rutas', { p_fecha: fecha, p_bloque: bloque });
  refrescar();
  if (error) return { error: error.message };
  return { error: data === 0 ? 'No hay envíos pagados sin ruta para ese día y bloque.' : undefined };
}

/** Publica una ruta en revisión. Si se escribe un monto, fija el pago al conductor. */
export async function publicarRuta(id: string, pago?: string) {
  const { supabase } = await requerirAdmin();
  const monto = parseGs(pago ?? '');
  const { error } = await supabase.rpc('pe_publicar_ruta', { p_ruta: id, p_pago: monto > 0 ? monto : null });
  refrescar();
  return { error: error?.message };
}

export async function desarmarRuta(id: string, motivo?: string) {
  const { supabase } = await requerirAdmin();
  const { error } = await supabase.rpc('pe_desarmar_ruta', { p_ruta: id, p_motivo: motivo ?? '' });
  refrescar();
  return { error: error?.message };
}

export async function quitarConductor(id: string, motivo?: string) {
  const { supabase } = await requerirAdmin();
  const { error } = await supabase.rpc('pe_soltar_ruta', { p_ruta: id, p_motivo: motivo ?? '' });
  refrescar();
  return { error: error?.message };
}

export async function desbloquearCodigo(envio: string) {
  const { supabase } = await requerirAdmin();
  const { error } = await supabase.rpc('pe_desbloquear_codigo', { p_envio: envio });
  refrescar();
  return { error: error?.message };
}

// ── Liquidaciones, reserva y siniestros (0062) ──

/** "1500 bono lluvia" o "-10000 paquete dañado" → monto y motivo. */
function montoYMotivo(texto?: string) {
  const m = (texto ?? '').trim().match(/^(-?[\d.]+)\s+(.+)$/);
  if (!m) return null;
  return { monto: Number(m[1].replace(/\./g, '')), motivo: m[2] };
}

export async function generarLiquidaciones(hasta: string) {
  const { supabase } = await requerirAdmin();
  const { data, error } = await supabase.rpc('pe_generar_liquidaciones', { p_hasta: hasta || null });
  refrescar();
  if (error) return { error: error.message };
  return { error: data === 0 ? 'No hay rutas terminadas sin liquidar hasta esa fecha.' : undefined };
}

export async function ajustarLiquidacion(id: string, texto?: string) {
  const { supabase } = await requerirAdmin();
  const x = montoYMotivo(texto);
  if (!x) return { error: 'Escribí el monto y el motivo, por ejemplo: -10000 paquete dañado' };
  const { error } = await supabase.rpc('pe_ajustar_liquidacion', { p_liq: id, p_monto: x.monto, p_motivo: x.motivo });
  refrescar();
  return { error: error?.message };
}

export async function pagarLiquidacion(id: string, referencia?: string) {
  const { supabase } = await requerirAdmin();
  const { error } = await supabase.rpc('pe_pagar_liquidacion', { p_liq: id, p_referencia: referencia ?? '' });
  refrescar();
  return { error: error?.message };
}

export async function anularLiquidacion(id: string, motivo?: string) {
  const { supabase } = await requerirAdmin();
  const { error } = await supabase.rpc('pe_anular_liquidacion', { p_liq: id, p_motivo: motivo ?? '' });
  refrescar();
  return { error: error?.message };
}

export async function ajustarReserva(texto?: string) {
  const { supabase } = await requerirAdmin();
  const x = montoYMotivo(texto);
  if (!x) return { error: 'Escribí el monto y el motivo, por ejemplo: 500000 aporte inicial' };
  const { error } = await supabase.rpc('pe_ajustar_reserva', { p_monto: x.monto, p_nota: x.motivo });
  refrescar();
  return { error: error?.message };
}

export async function resolverSiniestro(id: string, estado: string, resolucion?: string, monto?: string, desde?: string, referencia?: string) {
  const { supabase } = await requerirAdmin();
  const { error } = await supabase.rpc('pe_resolver_siniestro', {
    p_id: id, p_estado: estado, p_resolucion: resolucion ?? '', p_monto: parseGs(monto ?? '') || 0, p_desde: desde || null, p_referencia: referencia || null,
  });
  refrescar();
  return { error: error?.message };
}
