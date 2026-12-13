import type { crearClienteServidor } from '@/lib/supabase/server';

/** Entidades y tiendas Profesional con el plan vigente (las campañas bancarias son solo para Profesional) */
export async function cargarOpciones(supabase: ReturnType<typeof crearClienteServidor>) {
  const [{ data: ent, error }, { data: tie }] = await Promise.all([
    supabase.from('entidades_financieras').select('id, nombre, estado').order('nombre'),
    supabase.from('vendedores').select('perfil_id, alias, plan, plan_vence_en').eq('plan', 'pro').order('alias').limit(500),
  ]);
  const ahora = Date.now();
  const tiendas = ((tie ?? []) as { perfil_id: string; alias: string; plan_vence_en: string | null }[])
    .filter((t) => t.alias && t.plan_vence_en && new Date(t.plan_vence_en).getTime() > ahora)
    .map(({ perfil_id, alias }) => ({ perfil_id, alias }));
  return { entidades: (ent ?? []) as { id: string; nombre: string; estado: string }[], tiendas, error: error?.message };
}
