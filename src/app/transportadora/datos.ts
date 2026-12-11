import type { crearClienteServidor } from '@/lib/supabase/server';
import type { EnvioPanel } from '@/lib/envios';

export type Filtros = {
  b?: string;
  q?: string;
  desde?: string;
  hasta?: string;
  depto?: string;
  ciudad?: string;
  sucursal?: string;
  modalidad?: string;
};

const fechaOk = (s?: string) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null);

/** Envíos de la transportadora con los filtros del panel (la bandeja se filtra después, para poder contar). */
export async function cargarEnvios(supabase: ReturnType<typeof crearClienteServidor>, f: Filtros) {
  const { data, error } = await supabase.rpc('tr_envios', {
    p_buscar: f.q?.trim() || null,
    p_estados: null,
    p_desde: fechaOk(f.desde),
    p_hasta: fechaOk(f.hasta),
    p_departamento: f.depto || null,
    p_ciudad: f.ciudad?.trim() || null,
    p_sucursal: f.sucursal || null,
    p_modalidad: f.modalidad === 'domicilio' || f.modalidad === 'sucursal' ? f.modalidad : null,
  });
  return { envios: (data ?? []) as EnvioPanel[], error: error?.message };
}

/** Hoy en Asunción (yyyy-mm-dd). */
export function hoyAsuncion() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Asuncion' }).format(new Date());
}

/** Atrasado: el retiro estaba para antes de hoy y todavía no lo retiraron. */
export function estaAtrasado(e: EnvioPanel, hoy = hoyAsuncion()) {
  return !!e.retiro_para && e.retiro_para < hoy && ['solicitud_recibida', 'retiro_programado', 'retiro_iniciado'].includes(e.estado);
}
