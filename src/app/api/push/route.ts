import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import webpush from 'web-push';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type Suscripcion = { endpoint: string; keys: { p256dh: string; auth: string } };

/**
 * Push del chat (0088). La base llama acá (trigger de notificaciones con pg_net) con el secreto compartido
 * PUSH_SECRETO y las suscripciones de la persona; acá se cifran y se mandan con las claves VAPID.
 * Las suscripciones vencidas (404/410) se borran.
 */
export async function POST(req: Request) {
  const secreto = process.env.PUSH_SECRETO;
  const publica = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privada = process.env.VAPID_PRIVATE_KEY;
  if (!secreto || !publica || !privada) return NextResponse.json({ error: 'Push no configurado' }, { status: 503 });
  if (req.headers.get('x-push-secreto') !== secreto) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });

  const cuerpo = (await req.json().catch(() => null)) as { suscripciones?: Suscripcion[]; titulo?: string; texto?: string; ruta?: string } | null;
  const subs = (cuerpo?.suscripciones ?? []).slice(0, 20);
  if (!subs.length) return NextResponse.json({ ok: true, enviados: 0 });

  webpush.setVapidDetails('mailto:info@pasamanos.com.py', publica, privada);
  const ruta = cuerpo?.ruta && cuerpo.ruta.startsWith('/') ? cuerpo.ruta : '/mensajes';
  const payload = JSON.stringify({ titulo: (cuerpo?.titulo ?? 'Pasamanos').slice(0, 120), texto: (cuerpo?.texto ?? '').slice(0, 200), ruta });

  const vencidas: string[] = [];
  let enviados = 0;
  await Promise.all(
    subs.map(async (s) => {
      try {
        await webpush.sendNotification(s, payload, { TTL: 3600, urgency: 'high' });
        enviados++;
      } catch (e) {
        const codigo = (e as { statusCode?: number }).statusCode;
        if (codigo === 404 || codigo === 410) vencidas.push(s.endpoint);
      }
    }),
  );

  if (vencidas.length && process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
    await Promise.all(vencidas.map((endpoint) => db.rpc('push_borrar_vencida', { p_endpoint: endpoint, p_secreto: secreto })));
  }
  return NextResponse.json({ ok: true, enviados, vencidas: vencidas.length });
}
