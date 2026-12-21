'use server';

import { revalidatePath } from 'next/cache';
import { crearClienteServidor } from '@/lib/supabase/server';
import { linkMapa } from '@/lib/envios';

/**
 * Guarda solo la ubicación de retiro (pin, dirección, referencia y horarios), sin pasar
 * por los 3 pasos de "Mis datos". Para los vendedores que se registraron antes del pin (0039).
 */
export async function guardarUbicacionRetiro(d: {
  lat: number | null;
  lng: number | null;
  direccion: string;
  referencia: string;
  horarios: string;
}): Promise<{ ok?: true; error?: string }> {
  const supabase = crearClienteServidor();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: 'Tu sesión expiró. Volvé a entrar.' };

  const ok = (n: number | null, min: number, max: number) => typeof n === 'number' && Number.isFinite(n) && n >= min && n <= max;
  if (!ok(d.lat, -28, -19) || !ok(d.lng, -63, -54)) return { error: 'Marcá en el mapa la puerta de tu casa o tienda (tiene que estar en Paraguay).' };
  if (!d.direccion.trim()) return { error: 'Escribí la dirección donde retiramos tus ventas.' };
  if (!d.horarios.trim()) return { error: 'Contanos qué días y en qué horario pueden pasar a retirar.' };

  const lat = Number(d.lat!.toFixed(6));
  const lng = Number(d.lng!.toFixed(6));
  const { data, error } = await supabase
    .from('vendedores_privado')
    .update({
      lat_retiro: lat,
      lng_retiro: lng,
      ubicacion_retiro: linkMapa(lat, lng),
      direccion_retiro: d.direccion.trim().slice(0, 200),
      referencia_retiro: d.referencia.trim().slice(0, 200),
      horarios_retiro: d.horarios.trim().slice(0, 120),
      actualizado_en: new Date().toISOString(),
    })
    .eq('perfil_id', user.id)
    .select('perfil_id');
  if (error) return { error: error.message };
  if (!data?.length) return { error: 'Primero completá tus datos de vendedor en Vender → Mis datos.' };

  revalidatePath('/vender');
  return { ok: true };
}
