import { crearClienteServidor } from '@/lib/supabase/server';

/** Indicadores públicos de una tienda (0073): solo datos reales; lo que no tiene datos queda en null */
export type Indicadores = { ventas: number; resenas: number; estrellas: number | null; respuesta_min: number | null };

export async function consultarIndicadores(ids: string[]): Promise<Record<string, Indicadores>> {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !ids.length) return {};
  const supabase = crearClienteServidor();
  const { data, error } = await supabase.rpc('tienda_indicadores', { p_vendedores: ids });
  // Antes de correr 0073 no hay indicadores: la ficha sigue igual, sin esos números
  if (error) return {};
  const r: Record<string, Indicadores> = {};
  for (const f of (data ?? []) as (Indicadores & { vendedor_id: string })[]) {
    r[f.vendedor_id] = {
      ventas: Number(f.ventas) || 0,
      resenas: Number(f.resenas) || 0,
      estrellas: f.estrellas == null ? null : Number(f.estrellas),
      respuesta_min: f.respuesta_min == null ? null : Number(f.respuesta_min),
    };
  }
  return r;
}

/** "menos de 1 h", "unas 3 h", "1 día" */
export function textoRespuesta(min: number) {
  if (min < 60) return 'menos de 1 h';
  const h = Math.round(min / 60);
  if (h < 24) return h === 1 ? 'alrededor de 1 h' : `unas ${h} h`;
  const d = Math.round(h / 24);
  return d === 1 ? '1 día' : `${d} días`;
}

export function textoEstrellas(n: number) {
  return n.toLocaleString('es-PY', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}
