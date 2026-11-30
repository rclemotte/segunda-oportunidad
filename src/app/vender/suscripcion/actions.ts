'use server';

import { revalidatePath } from 'next/cache';
import { crearClienteServidor } from '@/lib/supabase/server';

export async function solicitarSuscripcion(plan: string, comprobantePath: string): Promise<{ error?: string }> {
  const supabase = crearClienteServidor();
  const { error } = await supabase.rpc('solicitar_suscripcion', { p_plan: plan, p_comprobante_path: comprobantePath });
  revalidatePath('/vender/suscripcion');
  revalidatePath('/vender');
  return { error: error?.message };
}

export async function activarPrueba(): Promise<{ error?: string }> {
  const supabase = crearClienteServidor();
  const { error } = await supabase.rpc('activar_prueba');
  revalidatePath('/vender/suscripcion');
  revalidatePath('/vender');
  return { error: error?.message };
}
