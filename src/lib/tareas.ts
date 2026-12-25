import type { SupabaseClient } from '@supabase/supabase-js';

/** Cuántas tareas de cada tipo esperan a Pasamanos (la misma bandeja de Admin → Tareas, 0040). Null si no se pudo consultar. */
export type CuentaTareas = Record<'incidencias' | 'entregas' | 'cotizar' | 'reembolsos' | 'atrasados' | 'sin_preparar', number>;

export async function contarTareas(supabase: SupabaseClient): Promise<CuentaTareas | null> {
  const { data } = await supabase.rpc('tareas_admin');
  if (!data) return null;
  const n = (clave: string) => ((data as Record<string, unknown[]>)[clave] ?? []).length;
  return { incidencias: n('incidencias'), entregas: n('entregas'), cotizar: n('cotizar'), reembolsos: n('reembolsos'), atrasados: n('atrasados'), sin_preparar: n('sin_preparar') };
}

export const totalTareas = (t: CuentaTareas | null) => (t ? Object.values(t).reduce((s, n) => s + n, 0) : 0);
