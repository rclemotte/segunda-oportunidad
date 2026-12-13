'use server';

import { revalidatePath } from 'next/cache';
import { requerirSesion } from '@/lib/sesion';
import { distanciaPorCalle } from '@/lib/rutas';

type R = { error?: string; id?: string; aviso?: string };
type Cliente = Awaited<ReturnType<typeof requerirSesion>>['supabase'];

function refrescar() {
  revalidatePath('/envios/comercio', 'layout');
  revalidatePath('/admin/pasamanos-envios', 'layout');
}

async function factor(supabase: Cliente) {
  const { data } = await supabase.from('ajustes').select('valor').eq('clave', 'pe_factor_estimado').maybeSingle();
  return Number(data?.valor ?? 1.35) || 1.35;
}

/** Calcula la distancia por calle en el servidor y la guarda en el envío. */
async function cotizar(supabase: Cliente, id: string): Promise<string | undefined> {
  const { data: e } = await supabase.from('envios_pe').select('retiro_lat, retiro_lng, dest_lat, dest_lng').eq('id', id).maybeSingle();
  if (!e || e.dest_lat == null || e.dest_lng == null) return undefined;
  const d = await distanciaPorCalle(Number(e.retiro_lat), Number(e.retiro_lng), Number(e.dest_lat), Number(e.dest_lng), await factor(supabase));
  const { error } = await supabase.rpc('pe_cotizar', { p_envio: id, p_km: d.km, p_min: d.min, p_fuente: d.fuente });
  return error?.message;
}

export async function crearEnvio(datos: Record<string, unknown>): Promise<R> {
  const { supabase } = await requerirSesion('/envios/comercio/envios');
  const { data, error } = await supabase.rpc('pe_crear_envio', { p: datos });
  if (error) return { error: error.message };
  const id = data as string;
  const e = await cotizar(supabase, id);
  refrescar();
  return { id, aviso: e ? `El envío quedó guardado pero no se pudo cotizar: ${e}` : undefined };
}

export async function recotizar(id: string): Promise<R> {
  const { supabase } = await requerirSesion('/envios/comercio/envios');
  const e = await cotizar(supabase, id);
  refrescar();
  return { error: e };
}

export async function crearVarios(filas: Record<string, unknown>[]): Promise<{ resultados: R[] }> {
  const resultados: R[] = [];
  for (const f of filas.slice(0, 200)) resultados.push(await crearEnvio(f));
  return { resultados };
}

export async function generarPago(ids: string[]): Promise<R> {
  const { supabase } = await requerirSesion('/envios/comercio/envios');
  const { data, error } = await supabase.rpc('pe_generar_pago', { p_envios: ids });
  refrescar();
  if (error) return { error: error.message };
  return { id: data as string };
}

export async function subirComprobante(pago: string, path: string): Promise<R> {
  const { supabase } = await requerirSesion('/envios/comercio/pagos');
  const { error } = await supabase.rpc('pe_subir_comprobante', { p_pago: pago, p_path: path });
  refrescar();
  return { error: error?.message };
}

export async function cancelarEnvio(id: string, motivo?: string): Promise<R> {
  const { supabase } = await requerirSesion('/envios/comercio/envios');
  const { error } = await supabase.rpc('pe_cancelar_envio', { p_envio: id, p_motivo: motivo ?? '' });
  refrescar();
  return { error: error?.message };
}

export async function editarDestino(id: string, datos: Record<string, unknown>): Promise<R> {
  const { supabase } = await requerirSesion('/envios/comercio/envios');
  const { error } = await supabase.rpc('pe_editar_destino', { p_envio: id, p: datos });
  if (error) return { error: error.message };
  const e = datos.dest_lat != null ? await cotizar(supabase, id) : undefined;
  refrescar();
  return { error: e };
}

export async function reportarSiniestro(id: string, tipo: string, descripcion: string, monto: number, fotos: string[]): Promise<R> {
  const { supabase } = await requerirSesion('/envios/comercio/envios');
  const { data, error } = await supabase.rpc('pe_reportar_siniestro', { p_envio: id, p_tipo: tipo, p_descripcion: descripcion, p_monto: monto, p_fotos: fotos });
  refrescar();
  if (error) return { error: error.message };
  return { id: data as string };
}
