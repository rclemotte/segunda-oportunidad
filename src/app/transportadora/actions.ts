'use server';

import { revalidatePath } from 'next/cache';
import { crearClienteServidor } from '@/lib/supabase/server';

async function rpc<T = unknown>(fn: string, args: Record<string, unknown>) {
  const supabase = crearClienteServidor();
  const { data, error } = await supabase.rpc(fn, args);
  revalidatePath('/transportadora', 'layout');
  revalidatePath('/logistica');
  return { data: data as T, error: error?.message };
}

export async function actualizarEstado(envioId: string, estado: string, nota: string, evidencia: string[]) {
  return rpc('tr_actualizar', { p_envio: envioId, p_estado: estado, p_nota: nota || null, p_evidencia: evidencia, p_origen: 'panel' });
}

export async function entregarConCodigo(envioId: string, codigo: string) {
  return rpc('tr_codigo', { p_envio: envioId, p_codigo: codigo });
}

export async function guardarGuia(envioId: string, guia: string) {
  return rpc('tr_guia', { p_envio: envioId, p_guia: guia });
}

export async function confirmarPaquete(envioId: string, pesoKg: number | null, dimensiones: string, paquetes: number | null) {
  return rpc('tr_paquete', { p_envio: envioId, p_peso_kg: pesoKg, p_dimensiones: dimensiones, p_paquetes: paquetes });
}

export type FilaImportada = { codigo?: string; guia?: string; estado?: string; nota?: string };

export async function importarEstados(filas: FilaImportada[]) {
  return rpc<{ fila: FilaImportada; ok: boolean; resultado: string }[]>('tr_importar', { p_filas: filas });
}

export async function guardarPersona(email: string, subrol: string, activo: boolean) {
  const r = await rpc('tr_guardar_usuario', { p_email: email, p_subrol: subrol, p_transportadora: null, p_activo: activo });
  revalidatePath('/admin/envios', 'layout');
  return r;
}

// ─── Lotes mayoristas (0051) ───
export async function marcarRetiroLote(retiroId: string, nota: string) {
  return rpc<number>('retiro_lote_retirado', { p_retiro: retiroId, p_nota: nota || null });
}

export async function estadoEnvioLote(envioId: string, estado: string, nota: string, guia: string) {
  return rpc('envio_lote_estado', { p_envio: envioId, p_estado: estado, p_nota: nota || null, p_guia: guia || null });
}
