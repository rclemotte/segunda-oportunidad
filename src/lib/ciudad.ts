import { cookies } from 'next/headers';
import { crearClienteServidor } from '@/lib/supabase/server';

export const COOKIE_CIUDAD = 'pasamanos_ciudad';

/**
 * Ciudad de quien navega, para "Tiendas de tu ciudad":
 * 1) la que eligió en /tiendas (cookie), 2) la de su perfil (0025), 3) la de su última compra, 4) ninguna.
 */
export async function ciudadDelComprador(): Promise<string | null> {
  const elegida = cookies().get(COOKIE_CIUDAD)?.value;
  if (elegida) return decodeURIComponent(elegida);
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) return null;
  const supabase = crearClienteServidor();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: perfil } = await supabase.from('perfiles').select('ciudad').eq('id', user.id).maybeSingle();
  const delPerfil = (perfil as { ciudad?: string } | null)?.ciudad?.trim();
  if (delPerfil) return delPerfil;
  const { data } = await supabase
    .from('compras')
    .select('direccion')
    .eq('comprador_id', user.id)
    .order('creado_en', { ascending: false })
    .limit(1)
    .maybeSingle();
  const ciudad = (data?.direccion as { ciudad?: string } | null)?.ciudad?.trim();
  return ciudad || null;
}
