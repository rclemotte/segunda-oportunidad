'use server';

import { createHash, randomUUID } from 'crypto';
import { cookies } from 'next/headers';
import { crearClienteServidor } from '@/lib/supabase/server';
import { COOKIE_VISITANTE } from '@/lib/anunciosVistos';

/** Denuncia de un anuncio (0067). Sin cuenta se identifica solo con el hash anónimo del navegador. */
export async function denunciarAnuncio(pieza: string, motivo: string, detalle: string) {
  if (!/^[0-9a-f-]{36}$/i.test(pieza)) return { error: 'Anuncio no válido' };
  const jar = cookies();
  let vid = jar.get(COOKIE_VISITANTE)?.value;
  if (!vid || !/^[0-9a-f-]{36}$/i.test(vid)) {
    vid = randomUUID();
    jar.set(COOKIE_VISITANTE, vid, { httpOnly: true, sameSite: 'lax', secure: true, path: '/', maxAge: 60 * 60 * 24 * 365 });
  }
  const visitante = createHash('sha256').update(`pm-ads:${vid}`).digest('hex');
  const { data, error } = await crearClienteServidor().rpc('ads_denunciar', { p_pieza: pieza, p_motivo: motivo, p_detalle: detalle.slice(0, 500), p_visitante: visitante });
  if (error) return { error: error.message };
  return { resultado: data as string };
}
