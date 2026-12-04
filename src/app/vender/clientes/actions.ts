'use server';

import { revalidatePath } from 'next/cache';
import { crearClienteServidor } from '@/lib/supabase/server';

export type DatosCliente = { nombre: string; telefono: string; ci_ruc: string; email: string; ciudad: string; notas: string };

function limpiar(d: DatosCliente) {
  return {
    nombre: d.nombre.trim().slice(0, 80),
    telefono: d.telefono.trim().slice(0, 30),
    ci_ruc: d.ci_ruc.trim().slice(0, 20),
    email: d.email.trim().slice(0, 120),
    ciudad: d.ciudad.trim().slice(0, 60),
    notas: d.notas.trim().slice(0, 1000),
  };
}

export async function guardarCliente(id: string | null, d: DatosCliente): Promise<{ id?: string; error?: string }> {
  const supabase = crearClienteServidor();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: 'Tu sesión expiró.' };
  const fila = limpiar(d);
  if (!fila.nombre) return { error: 'Escribí el nombre del cliente.' };
  const r = id
    ? await supabase.from('clientes').update({ ...fila, actualizado_en: new Date().toISOString() }).eq('id', id).select('id').single()
    : await supabase.from('clientes').insert({ ...fila, vendedor_id: user.id }).select('id').single();
  if (r.error) return { error: r.error.message.includes('row-level security') ? 'Los clientes son parte de los planes pagos.' : r.error.message };
  revalidatePath('/vender/clientes', 'layout');
  revalidatePath('/vender/caja');
  return { id: r.data.id };
}

export async function borrarCliente(id: string) {
  const supabase = crearClienteServidor();
  const { error } = await supabase.from('clientes').delete().eq('id', id);
  revalidatePath('/vender/clientes', 'layout');
  return { error: error?.message };
}
