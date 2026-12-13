import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { PASARELAS, PasarelaNoDisponible } from '@/lib/pagos/pasarela';

export const dynamic = 'force-dynamic';

/**
 * Avisos automáticos (webhooks) de la procesadora (0057). Apagado mientras no haya convenio:
 * responde 503 y no toca nada. Cuando se habilite, el aviso se verifica con la firma de la procesadora,
 * se busca el cobro por su referencia y se aplica con pago_transicion(), que ignora avisos repetidos.
 */
export async function POST(req: Request, { params }: { params: { pasarela: string } }) {
  const pasarela = PASARELAS[params.pasarela];
  if (!pasarela || pasarela.codigo === 'transferencia') return NextResponse.json({ error: 'Pasarela desconocida' }, { status: 404 });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const clave = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!pasarela.configurada() || !url || !clave) return NextResponse.json({ error: `${pasarela.nombre} no está habilitada` }, { status: 503 });

  try {
    const aviso = await pasarela.verificarAviso(req);
    const db = createClient(url, clave, { auth: { persistSession: false } });
    const { data: pago } = await db.from('pagos').select('id').eq('pasarela', pasarela.codigo).eq('referencia_externa', aviso.referencia).maybeSingle();
    if (!pago) return NextResponse.json({ error: 'Cobro no encontrado' }, { status: 404 });
    const { error } = await db.rpc('pago_transicion', {
      p_pago: pago.id, p_estado: aviso.estado, p_monto: aviso.monto_gs ?? null, p_nota: '', p_evento: aviso.evento, p_fuente: 'pasarela',
    });
    if (error) return NextResponse.json({ error: error.message }, { status: 409 });
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof PasarelaNoDisponible) return NextResponse.json({ error: e.message }, { status: 503 });
    return NextResponse.json({ error: 'Aviso inválido' }, { status: 400 });
  }
}
