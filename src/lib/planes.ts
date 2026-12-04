import type { SupabaseClient } from '@supabase/supabase-js';
import { PLANES_DEFECTO, planVigente, type CodigoPlan, type Plan } from '@/lib/catalogo';

/** Los cuatro planes con los valores de la tabla `planes` (o los de fábrica si no responde). */
export async function cargarPlanes(supabase: SupabaseClient): Promise<Record<CodigoPlan, Plan>> {
  const { data } = await supabase.from('planes').select('*').order('orden');
  const planes = { ...PLANES_DEFECTO };
  for (const p of (data ?? []) as Plan[])
    planes[p.codigo] = {
      ...PLANES_DEFECTO[p.codigo],
      ...p,
      comision_pct: Number(p.comision_pct),
      // Columnas de 0019: si todavía no se corrió, quedan las de fábrica
      dias_publicacion: Number(p.dias_publicacion ?? PLANES_DEFECTO[p.codigo]?.dias_publicacion ?? 7),
      revende: p.revende ?? PLANES_DEFECTO[p.codigo]?.revende ?? false,
    };
  return planes;
}

/** Tope de comisión de promoción (0 = sin tope), de la tabla `ajustes`. */
export async function cargarTopeComision(supabase: SupabaseClient): Promise<number> {
  const { data } = await supabase.from('ajustes').select('valor').eq('clave', 'comision_tope_pct').maybeSingle();
  return Number(data?.valor ?? 0);
}

export function comisionConTope(pct: number, tope: number) {
  return tope > 0 ? Math.min(pct, tope) : pct;
}

/** Plan que rige hoy para el vendedor y la comisión que se le cobra (igual que public.comision_vendedor). */
export async function planDelVendedor(supabase: SupabaseClient, vendedor: { plan: string | null; plan_vence_en: string | null } | null) {
  const [planes, tope] = await Promise.all([cargarPlanes(supabase), cargarTopeComision(supabase)]);
  const codigo = planVigente(vendedor?.plan, vendedor?.plan_vence_en);
  const plan = planes[codigo];
  return { planes, codigo, plan, comision: comisionConTope(plan.comision_pct, tope), tope };
}
