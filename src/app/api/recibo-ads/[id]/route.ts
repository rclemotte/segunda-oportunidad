import { NextResponse, type NextRequest } from 'next/server';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { crearClienteServidor } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const VIOLETA = rgb(0x47 / 255, 0x0a / 255, 0x7f / 255);
const LIMA = rgb(0xd9 / 255, 1, 0);
const GRIS = rgb(0.4, 0.4, 0.4);
const limpio = (s: unknown) => String(s ?? '').replace(/[^\x20-\x7E\xA0-\xFF]/g, '').trim();
const gs = (n: unknown) => 'Gs ' + Math.round(Number(n ?? 0)).toLocaleString('es-PY').replace(/,/g, '.');
const dia = (s: unknown) => (s ? new Date(/^\d{4}-\d{2}-\d{2}$/.test(String(s)) ? `${s}T12:00:00Z` : String(s)).toLocaleDateString('es-PY', { timeZone: 'America/Asuncion', day: '2-digit', month: '2-digit', year: 'numeric' }) : '-');

/**
 * Recibo de una campaña de Pasamanos Ads (no válido como factura). Lo ve el anunciante dueño o el admin:
 * la lectura pasa por RLS de ads_campanas / ads_pagos.
 */
export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  if (!/^[0-9a-f-]{36}$/i.test(params.id)) return NextResponse.json({ error: 'Campaña inválida' }, { status: 400 });
  const supabase = crearClienteServidor();
  const { data: c } = await supabase.from('ads_campanas').select('*').eq('id', params.id).maybeSingle();
  const { data: g } = await supabase.from('ads_pagos').select('*').eq('campana_id', params.id).maybeSingle();
  if (!c || !g || g.estado !== 'acreditado') return NextResponse.json({ error: 'No hay un pago acreditado para esta campaña' }, { status: 404 });
  const [{ data: a }, { data: e }] = await Promise.all([
    supabase.from('ads_anunciantes').select('*').eq('id', c.anunciante_id).maybeSingle(),
    supabase.from('ads_espacios').select('nombre').eq('codigo', c.espacio).maybeSingle(),
  ]);

  const pdf = await PDFDocument.create();
  pdf.setTitle(`Recibo ${limpio(g.recibo_numero)}`);
  const f = await pdf.embedFont(StandardFonts.Helvetica);
  const fb = await pdf.embedFont(StandardFonts.HelveticaBold);
  const W = 595;
  const H = 842;
  const M = 48;
  const p = pdf.addPage([W, H]);
  p.drawRectangle({ x: 0, y: H - 70, width: W, height: 70, color: VIOLETA });
  p.drawText('pasamanos ads', { x: M, y: H - 44, size: 20, font: fb, color: rgb(1, 1, 1) });
  const t = `RECIBO ${limpio(g.recibo_numero)}`;
  p.drawText(t, { x: W - M - fb.widthOfTextAtSize(t, 13), y: H - 40, size: 13, font: fb, color: LIMA });
  let y = H - 100;
  p.drawText('NO VALIDO COMO FACTURA', { x: M, y, size: 11, font: fb, color: rgb(0.75, 0.1, 0.1) });
  y -= 30;
  const fila = (k: string, v: unknown, negrita = false) => {
    p.drawText(limpio(k), { x: M, y, size: 10, font: fb, color: GRIS });
    p.drawText(limpio(v) || '-', { x: M + 150, y, size: 10, font: negrita ? fb : f });
    y -= 18;
  };
  const titulo = (s: string) => {
    y -= 6;
    p.drawText(limpio(s).toUpperCase(), { x: M, y, size: 9, font: fb, color: VIOLETA });
    p.drawLine({ start: { x: M, y: y - 4 }, end: { x: W - M, y: y - 4 }, thickness: 0.6, color: VIOLETA });
    y -= 22;
  };
  titulo('Recibimos de');
  fila('Nombre', a?.fact_razon_social || a?.razon_social || a?.nombre);
  fila('RUC / CI', a?.fact_ruc || a?.ruc || '-');
  fila('Contacto', [a?.fact_email || a?.email, a?.telefono].filter(Boolean).join(' · '));
  titulo('Concepto');
  fila('Servicio', `Publicidad Pasamanos Ads - campaña #${c.numero}`);
  fila('Espacio', `${limpio(e?.nombre ?? c.espacio)}${c.exclusivo ? ' (exclusivo)' : ''}${c.items > 1 ? ` - ${c.items} productos` : ''}`);
  fila('Período', `${dia(c.desde)} al ${dia(c.hasta)} (${c.dias} ${c.dias === 1 ? 'dia' : 'dias'})`);
  fila('Precio', `${gs(c.precio_dia_gs)} por dia${c.items > 1 ? ' y producto' : ''}`);
  fila('Subtotal', gs(c.subtotal_gs));
  if (Number(c.descuento_gs) > 0) fila(`Descuento plan (${c.descuento_pct}%)`, '-' + gs(c.descuento_gs));
  fila('Total recibido', gs(g.monto_gs), true);
  titulo('Pago');
  fila('Forma', 'Transferencia bancaria');
  fila('Referencia', g.referencia);
  fila('Operacion del banco', g.referencia_banco);
  fila('Acreditado el', dia(g.acreditado_en));
  y -= 20;
  for (const l of [
    'Este comprobante acredita el pago anticipado de una campaña publicitaria en Pasamanos.',
    'No es una factura legal. Pasamanos no garantiza ventas como resultado de la campaña.',
    `Condiciones aceptadas: Pasamanos Ads v${limpio(c.condiciones_version) || '1.0'}.`,
  ]) {
    p.drawText(l, { x: M, y, size: 8.5, font: f, color: GRIS });
    y -= 13;
  }
  p.drawText('pasamanos.com.py', { x: M, y: 40, size: 9, font: fb, color: VIOLETA });

  const bytes = await pdf.save();
  return new NextResponse(Buffer.from(bytes), {
    headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="${limpio(g.recibo_numero)}.pdf"` },
  });
}
