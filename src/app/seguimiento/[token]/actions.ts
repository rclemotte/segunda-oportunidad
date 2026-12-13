'use server';

import { revalidatePath } from 'next/cache';
import { crearClienteServidor } from '@/lib/supabase/server';
import { distanciaPorCalle } from '@/lib/rutas';

export async function confirmarUbicacion(token: string, lat: number | null, lng: number | null, referencia: string, disponibilidad: string) {
  const supabase = crearClienteServidor();
  const { data, error } = await supabase.rpc('pe_confirmar_ubicacion', {
    p_token: token, p_lat: lat, p_lng: lng, p_referencia: referencia, p_disponibilidad: disponibilidad,
  });
  if (error) return { error: error.message };
  const r = data as { recotizar: boolean; lat1: number; lng1: number };
  if (r?.recotizar && lat != null && lng != null) {
    const { data: f } = await supabase.from('ajustes').select('valor').eq('clave', 'pe_factor_estimado').maybeSingle();
    const d = await distanciaPorCalle(Number(r.lat1), Number(r.lng1), lat, lng, Number(f?.valor ?? 1.35) || 1.35);
    const { error: e2 } = await supabase.rpc('pe_cotizar_token', { p_token: token, p_km: d.km, p_min: d.min, p_fuente: d.fuente });
    if (e2) return { error: `Guardamos tu ubicación, pero: ${e2.message}` };
  }
  revalidatePath(`/seguimiento/${token}`);
  return {};
}
