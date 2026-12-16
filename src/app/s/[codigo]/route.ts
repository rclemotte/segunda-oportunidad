import { NextResponse, type NextRequest } from 'next/server';
import { crearClienteServidor } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

/**
 * Enlace con seguimiento de Pasamanos Social (0075): pasamanos.com.py/s/<código>.
 * Cuenta el clic, guarda el código 30 días (para atribuir carrito y compra) y lleva al producto o a la tienda.
 */
export async function GET(req: NextRequest, { params }: { params: { codigo: string } }) {
  const codigo = params.codigo;
  const base = new URL(req.url);
  if (!/^[a-zA-Z0-9]{8}$/.test(codigo) || !process.env.NEXT_PUBLIC_SUPABASE_URL) return NextResponse.redirect(new URL('/', base));
  const supabase = crearClienteServidor();
  const { data } = await supabase.rpc('abrir_enlace', { p_codigo: codigo });
  const fila = ((data ?? []) as { prenda_id: string | null; vendedor_id: string; slug: string }[])[0];
  if (!fila) return NextResponse.redirect(new URL('/', base));
  const destino = fila.prenda_id ? `/prenda/${fila.prenda_id}` : `/tienda/${fila.slug}`;
  const res = NextResponse.redirect(new URL(destino, base));
  res.cookies.set('pm_ref', codigo, { maxAge: 60 * 60 * 24 * 30, path: '/', sameSite: 'lax' });
  return res;
}
