import { createHash, randomUUID } from 'crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { crearClienteServidor } from '@/lib/supabase/server';
import { COOKIE_VISITANTE, esRobot } from '@/lib/anunciosVistos';

export const dynamic = 'force-dynamic';

/**
 * Clic en un anuncio (Pasamanos Ads, 0066): lo cuenta con el antifraude y lleva al destino.
 * El navegador se reconoce solo por una cookie al azar, que se guarda como hash: nada personal.
 */
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const inicio = new URL('/', req.url);
  if (!/^[0-9a-f-]{36}$/i.test(params.id)) return NextResponse.redirect(inicio);
  const vid = req.cookies.get(COOKIE_VISITANTE)?.value;
  const nuevo = vid && /^[0-9a-f-]{36}$/i.test(vid) ? null : randomUUID();
  const visitante = createHash('sha256').update(`pm-ads:${nuevo ?? vid}`).digest('hex');
  const robot = esRobot(req.headers.get('user-agent'));

  let destino = '/';
  try {
    const { data } = await crearClienteServidor().rpc('ads_clic', { p_pieza: params.id, p_visitante: visitante, p_robot: robot });
    const d = (data as { destino?: string | null } | null)?.destino;
    if (typeof d === 'string' && (d.startsWith('/') || /^https:\/\//i.test(d)) && !d.startsWith('//')) destino = d;
  } catch (e) {
    console.error('ads_clic', e);
  }
  const res = NextResponse.redirect(destino.startsWith('/') ? new URL(destino, req.url) : destino, 302);
  res.headers.set('cache-control', 'no-store');
  res.headers.set('x-robots-tag', 'noindex, nofollow');
  if (nuevo) res.cookies.set(COOKIE_VISITANTE, nuevo, { httpOnly: true, sameSite: 'lax', secure: true, path: '/', maxAge: 60 * 60 * 24 * 365 });
  return res;
}
