import type { crearClienteServidor } from '@/lib/supabase/server';
import type { Entrega } from '@/lib/entregas';

type Cliente = ReturnType<typeof crearClienteServidor>;

/** URLs firmadas (1 hora) de las evidencias del bucket privado `entregas`. */
export async function firmarEvidencias(supabase: Cliente, pedidos: { entrega?: Entrega | null }[]): Promise<Record<string, string>> {
  const paths = pedidos.flatMap((p) => p.entrega?.archivos ?? []);
  if (!paths.length) return {};
  const { data } = await supabase.storage.from('entregas').createSignedUrls(paths, 3600);
  return Object.fromEntries((data ?? []).filter((x) => x.signedUrl && x.path).map((x) => [x.path as string, x.signedUrl]));
}

export function sitioPublico() {
  return (process.env.NEXT_PUBLIC_SITE_URL || 'https://www.pasamanos.com.py').replace(/\/$/, '');
}
