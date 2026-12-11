import { NextResponse, type NextRequest } from 'next/server';
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import QRCode from 'qrcode';
import { crearClienteServidor } from '@/lib/supabase/server';
import { sitioPublico } from '@/lib/entregasServidor';
import { code128B } from '@/lib/code128';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type Parte = { nombre?: string; ci?: string; telefono?: string; direccion?: string; barrio?: string; referencia?: string; ciudad?: string; departamento?: string; sucursal?: string; sucursal_direccion?: string };
type Datos = {
  codigo: string;
  guia: string | null;
  modalidad: 'domicilio' | 'sucursal';
  transportadora: string;
  pedido_numero: number;
  paquetes: number;
  prendas: number;
  peso: number | null;
  retiro_para: string | null;
  remitente: Parte;
  destinatario: Parte;
};

const MM = 2.8346;
const VIOLETA = rgb(0x47 / 255, 0x0a / 255, 0x7f / 255);

// Helvetica estándar solo tiene WinAnsi: se reemplaza lo que no entra
const limpio = (s: unknown) => String(s ?? '').replace(/[^\x20-\x7E\xA0-\xFF]/g, '').trim();

function envolver(texto: string, fuente: PDFFont, tam: number, ancho: number) {
  const palabras = limpio(texto).split(/\s+/);
  const lineas: string[] = [];
  let actual = '';
  for (const p of palabras) {
    const prueba = actual ? `${actual} ${p}` : p;
    if (fuente.widthOfTextAtSize(prueba, tam) > ancho && actual) {
      lineas.push(actual);
      actual = p;
    } else actual = prueba;
  }
  if (actual) lineas.push(actual);
  return lineas;
}

function bloque(page: PDFPage, f: PDFFont, fb: PDFFont, titulo: string, lineas: string[], x: number, y: number, ancho: number) {
  page.drawText(titulo, { x, y, size: 7, font: fb, color: VIOLETA });
  let yy = y - 11;
  lineas.filter(Boolean).forEach((l, i) => {
    for (const parte of envolver(l, i === 0 ? fb : f, i === 0 ? 11 : 9, ancho)) {
      page.drawText(parte, { x, y: yy, size: i === 0 ? 11 : 9, font: i === 0 ? fb : f });
      yy -= i === 0 ? 13 : 11;
    }
  });
  return yy;
}

/** Etiqueta 100 × 150 mm con QR y código de barras. La ven el vendedor, la transportadora asignada y Logística. */
export async function GET(_req: NextRequest, { params }: { params: { codigo: string } }) {
  const supabase = crearClienteServidor();
  const { data, error } = await supabase.rpc('envio_etiqueta', { p_codigo: params.codigo });
  if (error || !data) return NextResponse.json({ error: error?.message ?? 'No encontrado' }, { status: 403 });
  const d = data as Datos;

  const pdf = await PDFDocument.create();
  pdf.setTitle(`Etiqueta ${d.codigo}`);
  const W = 100 * MM;
  const H = 150 * MM;
  const page = pdf.addPage([W, H]);
  const f = await pdf.embedFont(StandardFonts.Helvetica);
  const fb = await pdf.embedFont(StandardFonts.HelveticaBold);
  const M = 6 * MM;

  // Encabezado
  page.drawRectangle({ x: 0, y: H - 16 * MM, width: W, height: 16 * MM, color: VIOLETA });
  page.drawText('pasamanos', { x: M, y: H - 10 * MM, size: 18, font: fb, color: rgb(1, 1, 1) });
  page.drawText(limpio(`${d.transportadora} · ${d.modalidad === 'sucursal' ? 'RETIRO EN SUCURSAL' : 'A DOMICILIO'}`), {
    x: M, y: H - 14 * MM, size: 7, font: fb, color: rgb(0.85, 1, 0),
  });

  // QR (abre el envío en el panel de la transportadora)
  const qr = await QRCode.toBuffer(`${sitioPublico()}/transportadora?q=${d.codigo}`, { margin: 0, width: 300, errorCorrectionLevel: 'M' });
  const qrImg = await pdf.embedPng(qr);
  const qrTam = 30 * MM;
  page.drawImage(qrImg, { x: W - M - qrTam, y: H - 20 * MM - qrTam, width: qrTam, height: qrTam });

  page.drawText(d.codigo, { x: M, y: H - 27 * MM, size: 22, font: fb });
  page.drawText(limpio(`Pedido #${d.pedido_numero}`), { x: M, y: H - 32 * MM, size: 9, font: f });
  page.drawText(limpio(`${d.paquetes} bulto(s) · ${d.prendas} prenda(s)${d.peso ? ` · ${d.peso} kg` : ''}`), { x: M, y: H - 36.5 * MM, size: 9, font: f });
  if (d.guia) page.drawText(limpio(`Guía ${d.guia}`), { x: M, y: H - 41 * MM, size: 9, font: fb });
  if (d.retiro_para) page.drawText(limpio(`Retiro: ${d.retiro_para.split('-').reverse().join('/')}`), { x: M, y: H - 45.5 * MM, size: 9, font: f });

  const anchoTxt = W - 2 * M;
  const dest = d.destinatario;
  let y = H - 56 * MM;
  page.drawLine({ start: { x: M, y: y + 5 * MM }, end: { x: W - M, y: y + 5 * MM }, thickness: 0.8, color: VIOLETA });
  y = bloque(page, f, fb, 'DESTINATARIO', [
    dest.nombre ?? '',
    [dest.ci && `CI ${dest.ci}`, dest.telefono && `Cel. ${dest.telefono}`].filter(Boolean).join(' · '),
    d.modalidad === 'sucursal' ? `Retira en sucursal ${dest.sucursal ?? ''}${dest.sucursal_direccion ? ` - ${dest.sucursal_direccion}` : ''}` : [dest.direccion, dest.barrio].filter(Boolean).join(', '),
    d.modalidad === 'sucursal' ? '' : dest.referencia ? `Ref.: ${dest.referencia}` : '',
    [dest.ciudad, dest.departamento].filter(Boolean).join(', ').toUpperCase(),
  ], M, y, anchoTxt);

  const rem = d.remitente;
  y -= 3 * MM;
  page.drawLine({ start: { x: M, y: y + 4 * MM }, end: { x: W - M, y: y + 4 * MM }, thickness: 0.5, color: rgb(0.8, 0.8, 0.8) });
  bloque(page, f, fb, 'REMITENTE', [
    rem.nombre ?? '',
    rem.telefono ? `Cel. ${rem.telefono}` : '',
    [rem.direccion, rem.barrio].filter(Boolean).join(', '),
    [rem.ciudad, rem.departamento].filter(Boolean).join(', '),
  ], M, y, anchoTxt);

  // Código de barras (Code 128)
  const barras = code128B(d.codigo);
  const total = barras.reduce((s, b) => s + b, 0);
  const anchoBarras = W - 2 * M;
  const modulo = anchoBarras / total;
  let x = M;
  const yB = 12 * MM;
  barras.forEach((b, i) => {
    if (i % 2 === 0) page.drawRectangle({ x, y: yB, width: b * modulo, height: 14 * MM, color: rgb(0, 0, 0) });
    x += b * modulo;
  });
  const ancho = fb.widthOfTextAtSize(d.codigo, 10);
  page.drawText(d.codigo, { x: (W - ancho) / 2, y: yB - 4.5 * MM, size: 10, font: fb });
  page.drawText('Pasamanos · www.pasamanos.com.py', { x: M, y: 3 * MM, size: 6, font: f, color: rgb(0.4, 0.4, 0.4) });

  const bytes = await pdf.save();
  return new NextResponse(Buffer.from(bytes), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="etiqueta-${d.codigo}.pdf"`,
      'Cache-Control': 'no-store',
    },
  });
}
