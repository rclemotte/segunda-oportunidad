import { requerirSesion } from '@/lib/sesion';
import type { Comercio } from '@/lib/enviosPropios';

/** Sesión + comercio aprobado (o null). */
export async function miComercio(volver: string) {
  const s = await requerirSesion(volver);
  const { data } = await s.supabase.from('comercios_logisticos').select('*').eq('perfil_id', s.user.id).maybeSingle();
  return { ...s, comercio: data as Comercio | null };
}

export async function ajustesPe(supabase: Awaited<ReturnType<typeof requerirSesion>>['supabase']) {
  const { data } = await supabase.from('ajustes').select('clave, valor').in('clave', [
    'pe_modo_prueba', 'pe_tope_paquete_gs', 'pe_peso_max_kg', 'pe_volumen_max_l', 'pe_cotizacion_horas', 'pe_pago_horas',
  ]);
  const a = Object.fromEntries((data ?? []).map((x) => [x.clave as string, Number(x.valor)]));
  return {
    prueba: (a.pe_modo_prueba ?? 1) !== 0,
    tope: a.pe_tope_paquete_gs ?? 200000,
    pesoMax: a.pe_peso_max_kg ?? 20,
    volMax: a.pe_volumen_max_l ?? 80,
    horasCot: a.pe_cotizacion_horas ?? 48,
    horasPago: a.pe_pago_horas ?? 48,
  };
}
