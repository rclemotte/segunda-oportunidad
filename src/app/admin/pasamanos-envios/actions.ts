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
