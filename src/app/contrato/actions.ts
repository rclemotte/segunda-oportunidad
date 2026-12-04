'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { crearClienteServidor } from '@/lib/supabase/server';
import { registrarAceptacion } from '@/lib/contrato';

function destinoSeguro(v: FormDataEntryValue | null) {
  const s = typeof v === 'string' ? v : '/cuenta/contrato';
  return s.startsWith('/') && !s.startsWith('//') ? s : '/cuenta/contrato';
}

export async function aceptarContrato(_: unknown, fd: FormData): Promise<{ error: string } | undefined> {
  if (fd.get('acepto') !== 'on') return { error: 'Marcá la casilla para aceptar el contrato.' };
  const supabase = crearClienteServidor();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: 'Tu sesión expiró. Volvé a ingresar.' };
  const r = await registrarAceptacion(supabase);
  if (r.error) return { error: r.error };
  revalidatePath('/', 'layout');
  redirect(destinoSeguro(fd.get('volver')));
}
