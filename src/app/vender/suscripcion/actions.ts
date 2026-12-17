'use server';

import { revalidatePath } from 'next/cache';
import { crearClienteServidor } from '@/lib/supabase/server';
import { avisarAdmins } from '@/lib/avisos';
import { gs } from '@/lib/format';

export async function solicitarSuscripcion(plan: string, comprobantePath: string): Promise<{ error?: string }> {
  const supabase = crearClienteServidor();
  const { error } = await supabase.rpc('solicitar_suscripcion', { p_plan: plan, p_comprobante_path: comprobantePath });
  if (!error) {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    const { data: v } = user ? await supabase.from('vendedores').select('alias').eq('perfil_id', user.id).maybeSingle() : { data: null };
    const { data: p } = await supabase.from('planes').select('nombre, precio_gs').eq('codigo', plan).maybeSingle();
    await avisarAdmins({
      asunto: `Pago de plan para validar: ${v?.alias ?? 'vendedor'}`,
      titulo: 'Un vendedor pagó un plan',
      lineas: [['Tienda', v?.alias ?? '—'], ['Plan', p?.nombre ?? plan], ...(p ? ([['Monto', gs(Number(p.precio_gs))]] as [string, string][]) : []), 'Validá la transferencia para activar el plan.'],
      boton: { texto: 'Ir a Suscripciones', ruta: '/admin/suscripciones' },
    });
  }
  revalidatePath('/vender/suscripcion');
  revalidatePath('/vender');
  return { error: error?.message };
}

/** Plan sin mensualidad por promo (planes.gratis_hasta, 0079): se activa sin transferencia */
export async function activarPlanGratis(plan: string): Promise<{ error?: string }> {
  const supabase = crearClienteServidor();
  const { error } = await supabase.rpc('activar_plan_gratis', { p_plan: plan });
  revalidatePath('/vender/suscripcion');
  revalidatePath('/vender', 'layout');
  return { error: error?.message };
}

export async function activarPrueba(): Promise<{ error?: string }> {
  const supabase = crearClienteServidor();
  const { error } = await supabase.rpc('activar_prueba');
  revalidatePath('/vender/suscripcion');
  revalidatePath('/vender');
  return { error: error?.message };
}
