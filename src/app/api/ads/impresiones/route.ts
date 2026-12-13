import { createHash, randomUUID } from 'crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { crearClienteServidor } from '@/lib/supabase/server';
import { COOKIE_VISITANTE, esRobot } from '@/lib/anunciosVistos';

export const dynamic = 'force-dynamic';

/** Impresiones de anuncios vistos en pantalla (Pasamanos Ads, 0066). Solo suma totales por día. */
export async function POST(req: NextRequest) {
  let piezas: string[] = [];
  try {
    const body = (await req.json()) as { piezas?: unknown };
    if (Array.isArray(body.piezas)) piezas = body.piezas.filter((x): x is string => typeof x === 'string' && /^[0-9a-f-]{36}$/i.test(x)).slice(0, 24);
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
  const vid = req.cookies.get(COOKIE_VISITANTE)?.value;
  const nuevo = vid && /^[0-9a-f-]{36}$/i.test(vid) ? null : randomUUID();
  const visitante = createHash('sha256').update(`pm-ads:${nuevo ?? vid}`).digest('hex');
  let contadas = 0;
  if (piezas.length) {
    const { data, error } = await crearClienteServidor().rpc('ads_registrar_impresiones', {
      p_piezas: piezas,
      p_visitante: visitante,
      p_robot: esRobot(req.headers.get('user-agent')),
    });
    if (error) console.error('ads_registrar_impresiones', error.message);
    contadas = Number(data) || 0;
  }
  const res = NextResponse.json({ ok: true, contadas });
  if (nuevo) res.cookies.set(COOKIE_VISITANTE, nuevo, { httpOnly: true, sameSite: 'lax', secure: true, path: '/', maxAge: 60 * 60 * 24 * 365 });
  return res;
}
