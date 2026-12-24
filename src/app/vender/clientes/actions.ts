'use server';

import { revalidatePath } from 'next/cache';
import type { FechaEspecial, MotivoContacto } from '@/lib/clientes';
import { crearClienteServidor } from '@/lib/supabase/server';

export type DatosCliente = { nombre: string; telefono: string; ci_ruc: string; email: string; ciudad: string; notas: string };
/** Lo que se agrega en la ficha completa (0108) */
export type FichaCliente = { telefono2: string; cumple: string; fechas: FechaEspecial[]; talles_ropa: string[]; talles_calzado: string[]; preferencias: string[]; acepta_promos: boolean };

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

const lista = (x: string[], max: number) => Array.from(new Set(x.map((t) => t.trim().slice(0, 40)).filter(Boolean))).slice(0, max);

function limpiarFicha(f: FichaCliente) {
  return {
    telefono2: f.telefono2.trim().slice(0, 30),
    cumple: f.cumple,
    fechas: f.fechas.map((x) => ({ nombre: x.nombre.trim().slice(0, 40) || 'Fecha especial', dia: x.dia })).slice(0, 6),
    talles_ropa: lista(f.talles_ropa, 10),
    talles_calzado: lista(f.talles_calzado, 10),
    preferencias: lista(f.preferencias, 15),
    acepta_promos: f.acepta_promos,
  };
}

/** Sin `ficha` se guardan solo los datos de contacto, como al cargar un cliente desde la venta */
export async function guardarCliente(id: string | null, d: DatosCliente, ficha?: FichaCliente): Promise<{ id?: string; error?: string }> {
  const supabase = crearClienteServidor();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: 'Tu sesión expiró.' };
  const fila = { ...limpiar(d), ...(ficha && limpiarFicha(ficha)) };
  if (!fila.nombre) return { error: 'Escribí el nombre del cliente.' };
  const r = id
    ? await supabase.from('clientes').update({ ...fila, actualizado_en: new Date().toISOString() }).eq('id', id).select('id').single()
    : await supabase.from('clientes').insert({ ...fila, vendedor_id: user.id }).select('id').single();
  if (r.error?.message.includes('clientes_ficha_ok')) return { error: 'Revisá las fechas y los talles: hay algún dato que no es válido.' };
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

/** Se tocó el WhatsApp de un cliente: queda anotado para no repetir el aviso */
export async function registrarContacto(clienteId: string, motivo: MotivoContacto) {
  const supabase = crearClienteServidor();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;
  await supabase.from('clientes_contactos').insert({ vendedor_id: user.id, cliente_id: clienteId, motivo });
  revalidatePath('/vender', 'layout');
}
