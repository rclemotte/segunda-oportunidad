'use server';

import { revalidatePath } from 'next/cache';
import { crearClienteServidor } from '@/lib/supabase/server';
import { AJUSTES_ENTREGA, INTERRUPTORES_ENTREGA } from '@/lib/entregas';

/** Guarda los plazos y condiciones de Admin → Entregas */
export async function guardarAjustesEntrega(form: FormData) {
  const supabase = crearClienteServidor();
  const filas: { clave: string; valor: number }[] = [];
  for (const a of AJUSTES_ENTREGA) {
    const v = Math.round(Number(String(form.get(a.clave) ?? '').trim()));
    if (!Number.isFinite(v) || v < 0 || v > 10000) throw new Error(`Revisá "${a.nombre}"`);
    filas.push({ clave: a.clave, valor: v });
  }
  for (const i of INTERRUPTORES_ENTREGA) filas.push({ clave: i.clave, valor: form.get(i.clave) ? 1 : 0 });
  const avisos = filas.filter((f) => f.clave.startsWith('ent_aviso_')).map((f) => f.valor);
  if (avisos.some((v, i) => i > 0 && v < avisos[i - 1])) throw new Error('Los avisos tienen que ir en orden (1º antes que 2º…)');
  if ((filas.find((f) => f.clave === 'ent_evidencia_min')?.valor ?? 1) < 1) throw new Error('Pedí al menos 1 evidencia');
  const { error } = await supabase.from('ajustes').upsert(filas);
  if (error) throw new Error(error.message);
  revalidatePath('/admin/entregas');
}
