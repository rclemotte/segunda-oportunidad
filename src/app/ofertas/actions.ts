'use server';

import { revalidatePath } from 'next/cache';
import { crearClienteServidor } from '@/lib/supabase/server';

type Resultado = { error?: string };

const CONTACTO = /(\+?595|09\d{2})[\s.-]?\d{3}[\s.-]?\d{3}|[\w.-]+@[\w-]+\.\w+|https?:\/\/|wa\.me/i;

export async function hacerOferta(prendaId: string, monto: number, mensaje: string): Promise<Resultado> {
  const supabase = crearClienteServidor();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: 'Ingresá a tu cuenta para ofertar.' };
  const texto = mensaje.trim().slice(0, 200);
  if (CONTACTO.test(texto)) return { error: 'No incluyas teléfonos, emails ni links: todo se hace por Pasamanos.' };

  const { error } = await supabase.rpc('hacer_oferta', { p_prenda: prendaId, p_monto: Math.round(monto), p_mensaje: texto });
  if (error) return { error: error.message };
  revalidatePath(`/prenda/${prendaId}`);
  revalidatePath('/vender/ofertas');
  return {};
}

export async function cancelarOferta(ofertaId: string): Promise<Resultado> {
  const supabase = crearClienteServidor();
  const { error } = await supabase.rpc('cancelar_oferta', { p_oferta: ofertaId });
  if (error) return { error: error.message };
  revalidatePath('/cuenta/ofertas');
  return {};
}

export async function responderOferta(ofertaId: string, aceptar: boolean, motivo = ''): Promise<Resultado> {
  const supabase = crearClienteServidor();
  const texto = motivo.trim().slice(0, 200);
  if (CONTACTO.test(texto)) return { error: 'No incluyas teléfonos, emails ni links.' };
  const { error } = await supabase.rpc('responder_oferta', { p_oferta: ofertaId, p_aceptar: aceptar, p_motivo: texto });
  if (error) return { error: error.message };
  revalidatePath('/vender/ofertas');
  revalidatePath('/vender');
  return {};
}
