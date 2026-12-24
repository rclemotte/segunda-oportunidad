'use server';

import { revalidatePath } from 'next/cache';
import { crearClienteServidor } from '@/lib/supabase/server';

type Respuesta = { id?: string; error?: string };

async function llamar(funcion: string, datos: Record<string, unknown>): Promise<Respuesta> {
  const { data, error } = await crearClienteServidor().rpc(funcion, datos);
  revalidatePath('/vender', 'layout');
  if (error) return { error: error.code === 'PGRST202' ? 'Falta actualizar la base. Avisale al administrador.' : error.message };
  return { id: typeof data === 'string' ? data : undefined };
}

export type DatosGasto = {
  categoria: string;
  concepto: string;
  monto: number;
  fecha: string;
  vence: string;
  comprobante: string | null;
  nota: string;
  pago: number;
  medio: string;
  deCaja: boolean;
  cadaMeses: number | null;
};

export async function registrarGasto(d: DatosGasto) {
  return llamar('registrar_gasto', {
    p_categoria: d.categoria, p_concepto: d.concepto, p_monto_gs: Math.round(d.monto), p_fecha: d.fecha, p_vence: d.vence, p_pago_gs: Math.round(d.pago),
    p_medio_pago: d.medio, p_de_caja: d.deCaja, p_cada_meses: d.cadaMeses, p_comprobante: d.comprobante, p_nota: d.nota,
  });
}

export async function editarGasto(id: string, d: Pick<DatosGasto, 'concepto' | 'monto' | 'fecha' | 'vence' | 'comprobante' | 'nota'>) {
  return llamar('editar_gasto', { p_gasto: id, p_concepto: d.concepto, p_monto_gs: Math.round(d.monto), p_fecha: d.fecha, p_vence: d.vence, p_comprobante: d.comprobante, p_nota: d.nota });
}

export async function pagarGasto(id: string, monto: number, medio: string, deCaja: boolean) {
  return llamar('registrar_pago_gasto', { p_gasto: id, p_monto_gs: Math.round(monto), p_medio_pago: medio, p_de_caja: deCaja });
}
export async function anularPagoGasto(id: string) {
  return llamar('anular_pago_gasto', { p_pago: id });
}
export async function anularGasto(id: string) {
  return llamar('anular_gasto', { p_gasto: id });
}
export async function dejarDeRepetir(id: string) {
  return llamar('dejar_de_repetir_gasto', { p_recurrente: id });
}

export type DatosEmpleado = { nombre: string; cargo: string; telefono: string; sueldo: number; comision: number; diaPago: number; ingreso: string; activo: boolean; notas: string };
export async function guardarEmpleado(id: string | null, d: DatosEmpleado) {
  return llamar('guardar_empleado', {
    p_id: id, p_nombre: d.nombre.slice(0, 80), p_cargo: d.cargo.slice(0, 60), p_telefono: d.telefono.slice(0, 30), p_sueldo_gs: Math.round(d.sueldo || 0),
    p_comision_pct: Math.min(100, Math.max(0, Number(d.comision) || 0)), p_dia_pago: d.diaPago, p_ingreso: d.ingreso || null, p_activo: d.activo, p_notas: d.notas.slice(0, 1000),
  });
}
export async function ajustarSueldo(gastoId: string, d: { sueldo: number; extra: number; descuento: number; nota: string }) {
  return llamar('ajustar_sueldo', { p_gasto: gastoId, p_sueldo_gs: Math.round(d.sueldo), p_extra_gs: Math.round(d.extra), p_descuento_gs: Math.round(d.descuento), p_nota: d.nota });
}
