'use server';

import { revalidatePath } from 'next/cache';
import { crearClienteServidor } from '@/lib/supabase/server';
import { esSocio } from '@/lib/sesion';
import { CATEGORIAS_FINANZAS } from '@/lib/finanzas';

export type DatosMovimiento = {
  id?: string;
  fecha: string;
  tipo: 'ingreso' | 'egreso';
  categoria: string;
  concepto: string;
  monto_gs: number;
  monto_usd: number | null;
  cambio_gs: number | null;
  persona: string;
  nota: string;
  frecuencia: 'unica' | 'mensual';
  comprobante_path: string | null;
};

async function cliente() {
  const supabase = crearClienteServidor();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || !(await esSocio(supabase))) return { supabase, user: null };
  return { supabase, user };
}

function validar(d: DatosMovimiento): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.fecha)) return 'Elegí la fecha';
  if (d.tipo !== 'ingreso' && d.tipo !== 'egreso') return 'Elegí si es ingreso o egreso';
  if (!CATEGORIAS_FINANZAS.some((c) => c.valor === d.categoria)) return 'Elegí una categoría';
  if (d.concepto.trim().length < 2) return 'Escribí el concepto';
  if (!(d.monto_gs > 0)) return 'El monto tiene que ser mayor a cero';
  if (!d.persona.trim()) return 'Elegí quién pagó o cobró';
  return null;
}

export async function guardarMovimiento(d: DatosMovimiento) {
  const { supabase, user } = await cliente();
  if (!user) return { error: 'Solo los socios pueden cargar movimientos' };
  const err = validar(d);
  if (err) return { error: err };
  const fila = {
    fecha: d.fecha,
    tipo: d.tipo,
    categoria: d.categoria,
    concepto: d.concepto.trim(),
    monto_gs: Math.round(d.monto_gs),
    monto_usd: d.monto_usd && d.monto_usd > 0 ? d.monto_usd : null,
    cambio_gs: d.monto_usd && d.cambio_gs && d.cambio_gs > 0 ? d.cambio_gs : null,
    persona: d.persona.trim(),
    nota: d.nota.trim().slice(0, 300),
    frecuencia: d.frecuencia === 'mensual' ? 'mensual' : 'unica',
    comprobante_path: d.comprobante_path,
    actualizado_en: new Date().toISOString(),
  };
  const { error } = d.id
    ? await supabase.from('finanzas_movimientos').update(fila).eq('id', d.id)
    : await supabase.from('finanzas_movimientos').insert({ ...fila, creado_por: user.id });
  revalidatePath('/admin/finanzas');
  return { error: error?.message };
}

export async function borrarMovimiento(id: string) {
  const { supabase, user } = await cliente();
  if (!user) return { error: 'Solo los socios pueden borrar movimientos' };
  const { error } = await supabase.from('finanzas_movimientos').delete().eq('id', id);
  revalidatePath('/admin/finanzas');
  return { error: error?.message };
}

/** Copia un movimiento a la fecha de hoy (para gastos que se repiten cada mes, como Supabase). */
export async function repetirMovimiento(id: string, fecha: string) {
  const { supabase, user } = await cliente();
  if (!user) return { error: 'Solo los socios pueden cargar movimientos' };
  const { data: m, error: e1 } = await supabase.from('finanzas_movimientos').select('*').eq('id', id).maybeSingle();
  if (e1 || !m) return { error: e1?.message ?? 'No encontramos el movimiento' };
  const { error } = await supabase.from('finanzas_movimientos').insert({
    fecha,
    tipo: m.tipo,
    categoria: m.categoria,
    concepto: m.concepto,
    monto_gs: m.monto_gs,
    monto_usd: m.monto_usd,
    cambio_gs: m.cambio_gs,
    persona: m.persona,
    nota: '',
    frecuencia: m.frecuencia ?? 'unica',
    creado_por: user.id,
  });
  revalidatePath('/admin/finanzas');
  return { error: error?.message };
}
