'use server';

import { revalidatePath } from 'next/cache';
import { crearClienteServidor } from '@/lib/supabase/server';

async function rpc<T = unknown>(fn: string, args: Record<string, unknown>) {
  const supabase = crearClienteServidor();
  const { data, error } = await supabase.rpc(fn, args);
  revalidatePath('/', 'layout');
  return { data: data as T, error: error?.message };
}

/** Incidencias y devoluciones (0040): acciones compartidas por todos los roles; el backend valida quién puede. */
export async function reportarIncidencia(pedidoId: string, tipo: string, descripcion: string, evidencias: string[] = []) {
  return rpc('reportar_incidencia', { p_pedido: pedidoId, p_tipo: tipo, p_descripcion: descripcion, p_evidencias: evidencias, p_monto: null });
}

export async function comentarIncidencia(incidenciaId: string, texto: string, evidencias: string[] = []) {
  return rpc('comentar_incidencia', { p_incidencia: incidenciaId, p_texto: texto, p_evidencias: evidencias });
}

export async function resolverIncidencia(incidenciaId: string, estado: string, resolucion: string, compensacion: number) {
  return rpc('resolver_incidencia', { p_incidencia: incidenciaId, p_estado: estado, p_resolucion: resolucion, p_compensacion: compensacion });
}

export async function reprogramarEnvio(envioId: string, fecha: string, nota: string) {
  return rpc('tr_reprogramar', { p_envio: envioId, p_fecha: fecha, p_nota: nota || null });
}

export async function crearDevolucion(pedidoId: string, motivo: string, costoACargo: string, reembolsoGs: number) {
  return rpc<string>('crear_devolucion', { p_pedido: pedidoId, p_motivo: motivo, p_costo_a_cargo: costoACargo, p_reembolso_gs: reembolsoGs });
}

export async function devolucionLista(envioId: string, datos: Record<string, string>, paquetes: number, pesoKg: number, fotos: string[]) {
  return rpc('devolucion_lista', { p_envio: envioId, p_datos: datos, p_paquetes: paquetes, p_peso_kg: pesoKg, p_fotos: fotos });
}

export async function devolucionRecibida(envioId: string, nota: string) {
  return rpc('devolucion_recibida', { p_envio: envioId, p_nota: nota || null });
}

export async function marcarReembolso(envioId: string, referencia: string) {
  return rpc('marcar_reembolso', { p_envio: envioId, p_referencia: referencia });
}

export async function cotizarEnvio(envioId: string, tarifaGs: number, nota: string) {
  return rpc('cotizar_envio', { p_envio: envioId, p_tarifa_gs: tarifaGs, p_nota: nota || null });
}
