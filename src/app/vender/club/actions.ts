'use server';

import { revalidatePath } from 'next/cache';
import { crearClienteServidor } from '@/lib/supabase/server';
import { avisarAdmins } from '@/lib/avisos';
import { validarRucOCedula } from '@/lib/ruc';
import { CLUB_CONDICIONES_VERSION, type TipoBeneficio } from '@/lib/club';

type R = { error?: string };

const falta0043 = (m: string) =>
  /club_solicitar|club_guardar_beneficio|club_cambiar_beneficio|club_beneficios|tipo_check|function .* does not exist/i.test(m)
    ? 'Falta actualizar la base (migraciones 0043 y 0044). Avisá al administrador.'
    : m;

/** Pedido de entrada a Pasamanos Club (solo Plan Profesional; lo aprueba el admin) */
export async function solicitarClub(d: { ruc: string; razonSocial: string; mensaje: string; acepta: boolean }): Promise<R> {
  const supabase = crearClienteServidor();
  const { data: user } = await supabase.auth.getUser();
  if (!user.user) return { error: 'Tu sesión expiró.' };
  const r = validarRucOCedula(d.ruc);
  if (!r.ok) return { error: r.error };
  d = { ...d, ruc: r.valor };
  const { error } = await supabase.rpc('club_solicitar', {
    p_ruc: d.ruc,
    p_razon_social: d.razonSocial,
    p_mensaje: d.mensaje,
    p_acepta: d.acepta,
    p_version: CLUB_CONDICIONES_VERSION,
  });
  if (error) return { error: falta0043(error.message) };
  const { data: v } = await supabase.from('vendedores').select('alias').eq('perfil_id', user.user.id).maybeSingle();
  await avisarAdmins({
    asunto: `Pasamanos Club: ${v?.alias ?? 'una tienda'} pidió entrar`,
    titulo: 'Nueva solicitud para Pasamanos Club',
    lineas: [
      ['Tienda', v?.alias ?? ''],
      [/-/.test(d.ruc) ? 'RUC' : 'Cédula', r.aviso ? `${d.ruc} (el dígito verificador no coincide)` : d.ruc],
      ['Razón social', d.razonSocial],
      ...(d.mensaje.trim() ? [d.mensaje.trim()] : []),
    ],
    boton: { texto: 'Revisar solicitud', ruta: '/admin/club' },
  });
  revalidatePath('/vender/club');
  return {};
}

export type DatosBeneficio = {
  nombre: string;
  descripcion: string;
  tipo: TipoBeneficio;
  valor: number;
  /** Solo envío (0044): formas de entrega, departamentos y ciudades; vacío = todas */
  metodos: string[];
  departamentos: string[];
  ciudades: string[];
  prendas: string[];
  categorias: string[];
  minimo_gs: number;
  tope_gs: number;
  /** yyyy-mm-dd en hora de Paraguay; vacío = sin fecha */
  desde: string;
  hasta: string;
  usos_max: number;
  por_comprador: number;
  presupuesto_gs: number;
  acumula_multiplica: boolean;
  acumula_individual: boolean;
  acumula_club: boolean;
};

const inicioDia = (d: string) => (/^\d{4}-\d{2}-\d{2}$/.test(d) ? `${d}T00:00:00-03:00` : '');
const finDia = (d: string) => (/^\d{4}-\d{2}-\d{2}$/.test(d) ? `${d}T23:59:59-03:00` : '');

export async function guardarBeneficio(id: string | null, d: DatosBeneficio): Promise<R & { estado?: string }> {
  const supabase = crearClienteServidor();
  const n = (x: number) => Math.max(0, Math.round(Number(x) || 0));
  const { data, error } = await supabase.rpc('club_guardar_beneficio', {
    p_id: id,
    p: {
      nombre: d.nombre,
      descripcion: d.descripcion,
      tipo: d.tipo,
      valor: d.tipo === 'pct' || d.tipo === 'cashback' ? Number(d.valor) || 0 : n(d.valor),
      prendas: d.prendas,
      categorias: d.categorias,
      metodos: d.metodos,
      departamentos: d.departamentos,
      ciudades: d.ciudades,
      minimo_gs: n(d.minimo_gs),
      tope_gs: n(d.tope_gs),
      desde: inicioDia(d.desde),
      hasta: finDia(d.hasta),
      usos_max: n(d.usos_max),
      por_comprador: n(d.por_comprador),
      presupuesto_gs: n(d.presupuesto_gs),
      acumula_multiplica: d.acumula_multiplica,
      acumula_individual: d.acumula_individual,
      acumula_club: d.acumula_club,
    },
  });
  if (error) return { error: falta0043(error.message) };
  const estado = (data as { estado?: string } | null)?.estado;
  if (estado === 'pendiente') {
    await avisarAdmins({
      asunto: 'Pasamanos Club: beneficio para aprobar',
      titulo: 'Una tienda creó un beneficio Club que necesita aprobación',
      lineas: [['Beneficio', d.nombre], ['Valor', d.tipo === 'pct' || d.tipo === 'cashback' ? `${d.valor}%` : `Gs. ${n(d.valor).toLocaleString('es-PY')}`]],
      boton: { texto: 'Revisar', ruta: '/admin/club' },
    });
  }
  revalidatePath('/vender/club');
  return { estado };
}

export async function cambiarBeneficio(id: string, accion: 'pausar' | 'activar' | 'borrar'): Promise<R> {
  const supabase = crearClienteServidor();
  const { error } = await supabase.rpc('club_cambiar_beneficio', { p_id: id, p_accion: accion });
  if (error) return { error: falta0043(error.message) };
  revalidatePath('/vender/club');
  return {};
}

// ── Referidos (0047): campañas "invitá a una amiga" (de la tienda o, desde el admin, de Pasamanos) ──
export type DatosCampanaReferido = {
  nombre: string;
  premio_nuevo_pts: number;
  premio_invita_pts: number;
  compra_min_gs: number;
  presupuesto_pts: number;
  max_por_invitador: number;
  hasta: string;
  pasamanos?: boolean;
};

export async function guardarCampanaReferido(id: string | null, d: DatosCampanaReferido): Promise<R> {
  const supabase = crearClienteServidor();
  const hasta = /^\d{4}-\d{2}-\d{2}$/.test(d.hasta) ? new Date(`${d.hasta}T23:59:59-03:00`).toISOString() : '';
  const { error } = await supabase.rpc('club_referido_guardar', {
    p_id: id,
    p: { ...d, hasta, presupuesto_pts: d.presupuesto_pts || '', max_por_invitador: d.max_por_invitador || '' },
  });
  if (error) return { error: /club_referido_guardar|does not exist/.test(error.message) ? 'Falta actualizar la base (migración 0047). Avisá al administrador.' : error.message };
  revalidatePath('/vender/club');
  revalidatePath('/admin/club');
  return {};
}

export async function activarCampanaReferido(id: string, activo: boolean): Promise<R> {
  const supabase = crearClienteServidor();
  const { error } = await supabase.rpc('club_referido_guardar', { p_id: id, p: { activo } });
  if (error) return { error: error.message };
  revalidatePath('/vender/club');
  revalidatePath('/admin/club');
  return {};
}
