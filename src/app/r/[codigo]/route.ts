import { NextResponse, type NextRequest } from 'next/server';

/** Link de invitación (0047): pasamanos.com.py/r/CODIGO guarda el código 30 días y lleva al Club */
export function GET(req: NextRequest, { params }: { params: { codigo: string } }) {
  const codigo = (params.codigo || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20);
  const res = NextResponse.redirect(new URL(`/club${codigo ? `?invita=${codigo}` : ''}`, req.url));
  if (codigo) res.cookies.set('pm-ref', codigo, { maxAge: 30 * 86400, path: '/', sameSite: 'lax' });
  return res;
}
