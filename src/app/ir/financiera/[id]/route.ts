import { NextResponse, type NextRequest } from 'next/server';
import { crearClienteServidor } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

/** Deriva a la página oficial de la entidad (0056): registra la derivación y agrega el código de referido de Pasamanos */
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const origen = req.nextUrl.searchParams.get('o') ?? 'otro';
  const volver = new URL('/beneficios', req.url);
  if (!/^[0-9a-f-]{36}$/i.test(params.id)) return NextResponse.redirect(volver);
  const { data, error } = await crearClienteServidor().rpc('derivar_producto_financiero', { p_producto: params.id, p_origen: origen });
  const destino = typeof data === 'string' ? data : '';
  // Solo enlaces https cargados por el admin (la base ya lo exige; se vuelve a revisar acá)
  if (error || !/^https:\/\//i.test(destino)) return NextResponse.redirect(volver);
  return NextResponse.redirect(destino, 302);
}
