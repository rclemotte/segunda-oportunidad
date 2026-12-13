import { NextResponse, type NextRequest } from 'next/server';
import { PDFDocument, StandardFonts, rgb, type PDFFont } from 'pdf-lib';
import QRCode from 'qrcode';
import { crearClienteServidor } from '@/lib/supabase/server';
import { code128B } from '@/lib/code128';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type Datos = {
  codigo: string; pedido: string; comercio: string; comercio_telefono: string; retiro_direccion: string; retiro_fecha: string;
  dest_nombre: string; dest_direccion: string; dest_ciudad: string; dest_referencia: string;
  contenido: string; cantidad: number; peso_kg: number; fragil: boolean; prueba: boolean; estado: string;
};

const MM = 2.8346;
const VIOLETA = rgb(0x47 / 255, 0x0a / 255, 0x7f / 255);
const limpio = (s: unknown) => String(s ?? '').replace(/[^\x20-\x7E\xA0-\xFF]/g, '').trim();

function lineas(texto: string, f: PDFFont, tam: number, ancho: number, max = 3) {
  const out: string[] = [];
  let actual = '';
  for (const p of limpio(texto).split(/\s+/)) {
    const prueba = actual ? `${actual} ${p}` : p;
    if (f.widthOfTextAtSize(prueba, tam) > ancho && actual) {
      out.push(actual);
      actual = p;
    } else actual = prueba;
  }
  if (actual) out.push(actual);
  return out.slice(0, max);
}

/**
 * Etiqueta 100 × 150 mm de Pasamanos Envíos. El QR lleva solo el código del envío (PE000123):
 * el conductor lo escanea al retirar. No lleva el enlace de seguimiento ni el código de recepción.
 * Acepta varios envíos separados por coma (una página por envío).
 */
export async function GET(_req: NextRequest, { params }: { params: { ids: string } }) {
  const supabase = crearClienteServidor();
  const ids = decodeURIComponent(params.ids).split(',').filter((x) => /^[0-9a-f-]{36}$/i.test(x)).slice(0, 60);
  if (!ids.length) return NextResponse.json({ error: 'Sin envíos' }, { status: 400 });

  const pdf = await PDFDocument.create();
  pdf.setTitle('Etiquetas Pasamanos Envíos');
  const f = await pdf.embedFont(StandardFonts.Helvetica);
  const fb = await pdf.embedFont(StandardFonts.HelveticaBold);
  const W = 100 * MM;
  const H = 150 * MM;
  const M = 6 * MM;

  for (const id of ids) {
    const { data, error } = await supabase.rpc('pe_etiqueta', { p_envio: id });
    if (error || !data) return NextResponse.json({ error: error?.message ?? 'No encontrado' }, { status: 403 });
    const d = data as Datos;
    const page = pdf.addPage([W, H]);

    page.drawRectangle({ x: 0, y: H - 16 * MM, width: W, height: 16 * MM, color: VIOLETA });
    page.drawText('pasamanos', { x: M, y: H - 10 * MM, size: 18, font: fb, color: rgb(1, 1, 1) });
    page.drawText(d.prueba ? 'ENVIOS · PRUEBA (SIN MERCADERIA REAL)' : 'ENVIOS', { x: M, y: H - 14 * MM, size: 7, font: fb, color: rgb(0.85, 1, 0) });

    const qr = await QRCode.toBuffer(d.codigo, { margin: 0, width: 300, errorCorrectionLevel: 'M' });
    const qrTam = 32 * MM;
    page.drawImage(await pdf.embedPng(qr), { x: W - M - qrTam, y: H - 20 * MM - qrTam, width: qrTam, height: qrTam });

    page.drawText(d.codigo, { x: M, y: H - 27 * MM, size: 22, font: fb });
    if (d.pedido) page.drawText(limpio(`Pedido ${d.pedido}`), { x: M, y: H - 32 * MM, size: 9, font: f });
    page.drawText(limpio(`${d.cantidad} producto(s) · ${d.peso_kg} kg`), { x: M, y: H - 36.5 * MM, size: 9, font: f });
    if (d.fragil) {
      page.drawRectangle({ x: M, y: H - 46 * MM, width: 24 * MM, height: 7 * MM, color: rgb(0.85, 0.1, 0.1) });
      page.drawText('FRAGIL', { x: M + 4 * MM, y: H - 43.8 * MM, size: 11, font: fb, color: rgb(1, 1, 1) });
    }

    const ancho = W - 2 * M;
    let y = H - 60 * MM;
    page.drawLine({ start: { x: M, y: y + 6 * MM }, end: { x: W - M, y: y + 6 * MM }, thickness: 0.8, color: VIOLETA });
    page.drawText('ENTREGAR A', { x: M, y, size: 7, font: fb, color: VIOLETA });
    y -= 13;
    for (const l of lineas(d.dest_nombre, fb, 13, ancho, 2)) { page.drawText(l, { x: M, y, size: 13, font: fb }); y -= 15; }
    for (const l of lineas(`${d.dest_direccion}${d.dest_ciudad ? `, ${d.dest_ciudad}` : ''}`, f, 10, ancho)) { page.drawText(l, { x: M, y, size: 10, font: f }); y -= 12; }
    for (const l of lineas(d.dest_referencia ? `Ref.: ${d.dest_referencia}` : '', f, 9, ancho, 2)) { page.drawText(l, { x: M, y, size: 9, font: f }); y -= 11; }

    y -= 6 * MM;
    page.drawLine({ start: { x: M, y: y + 4 * MM }, end: { x: W - M, y: y + 4 * MM }, thickness: 0.5, color: rgb(0.8, 0.8, 0.8) });
    page.drawText('REMITENTE', { x: M, y, size: 7, font: fb, color: VIOLETA });
    y -= 12;
    page.drawText(limpio(d.comercio), { x: M, y, size: 10, font: fb });
    y -= 12;
    for (const l of lineas(d.retiro_direccion, f, 9, ancho, 2)) { page.drawText(l, { x: M, y, size: 9, font: f }); y -= 11; }

    const barras = code128B(d.codigo);
    const total = barras.reduce((s, b) => s + b, 0);
    const modulo = (W - 2 * M) / total;
    let x = M;
    const yB = 12 * MM;
    barras.forEach((b, i) => {
      if (i % 2 === 0) page.drawRectangle({ x, y: yB, width: b * modulo, height: 14 * MM, color: rgb(0, 0, 0) });
      x += b * modulo;
    });
    const a = fb.widthOfTextAtSize(d.codigo, 10);
    page.drawText(d.codigo, { x: (W - a) / 2, y: yB - 4.5 * MM, size: 10, font: fb });
    page.drawText('El destinatario recibe con su codigo de 6 digitos. Nunca lo pidas por adelantado.', { x: M, y: 3 * MM, size: 5.5, font: f, color: rgb(0.4, 0.4, 0.4) });
  }

  const bytes = await pdf.save();
  return new NextResponse(Buffer.from(bytes), {
    headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': 'inline; filename="etiquetas-pasamanos-envios.pdf"', 'Cache-Control': 'no-store' },
  });
}
