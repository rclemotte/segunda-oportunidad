'use server';

import { revalidatePath } from 'next/cache';
import { requerirSesion } from '@/lib/sesion';

function refrescar() {
  revalidatePath('/envios/conductor', 'layout');
  revalidatePath('/admin/pasamanos-envios', 'layout');
}

export async function aceptarRuta(ruta: string, vehiculo: string) {
  const { supabase } = await requerirSesion('/envios/conductor/rutas');
  const { error } = await supabase.rpc('pe_aceptar_ruta', { p_ruta: ruta, p_vehiculo: vehiculo });
  refrescar();
  return { error: error?.message };
}

export async function soltarRuta(ruta: string, motivo?: string) {
  const { supabase } = await requerirSesion('/envios/conductor/rutas');
  const { error } = await supabase.rpc('pe_soltar_ruta', { p_ruta: ruta, p_motivo: motivo ?? '' });
  refrescar();
  return { error: error?.message };
}
