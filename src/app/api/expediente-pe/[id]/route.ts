import { NextResponse, type NextRequest } from 'next/server';
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { crearClienteServidor } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type Obj = Record<string, unknown>;
type Expediente = {
  envio: Obj; comercio: Obj | null; pago: Obj | null; ruta: Obj | null; conductor: Obj | null;
  eventos: { cuando: string; estado: string | null; tipo: string; nota: string | null; actor: string; lat: number | null; lng: number | null; evidencia: string[]; publico: boolean }[];
  siniestros: Obj[];
  aceptaciones: { documento: string; version: string; hash: string; ip: string | null; cuando: string }[];
  generado_en: string;
};

const VIOLETA = rgb(0x47 / 255, 0x0a / 255, 0x7f / 255);
const GRIS = rgb(0.4, 0.4, 0.4);
const limpio = (s: unknown) => String(s ?? '').replace(/[^\x20-\x7E\xA0-\xFF]/g, '').trim();
const gs = (n: unknown) => 'Gs ' + Math.round(Number(n ?? 0)).toLocaleString('es-PY').replace(/,/g, '.');
const hora = (s: unknown) =>
  s ? new Date(String(s)).toLocaleString('es-PY', { timeZone: 'America/Asuncion', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '-';

/** Escribe páginas A4 de arriba hacia abajo y agrega una nueva cuando se llena. */
class Hoja {
  page!: PDFPage;
  y = 0;
  readonly W = 595;
  readonly H = 842;
  readonly M = 40;
  constructor(private pdf: PDFDocument, private f: PDFFont, private fb: PDFFont, private titulo: string) { this.nueva(); }
  nueva() {
    this.page = this.pdf.addPage([this.W, this.H]);
    this.page.drawRectangle({ x: 0, y: this.H - 34, width: this.W, height: 34, color: VIOLETA });
    this.page.drawText('pasamanos envios', { x: this.M, y: this.H - 22, size: 13, font: this.fb, color: rgb(1, 1, 1) });
    this.page.drawText(this.titulo, { x: this.W - this.M - this.fb.widthOfTextAtSize(this.titulo, 10), y: this.H - 22, size: 10, font: this.fb, color: rgb(0.85, 1, 0) });
    this.y = this.H - 56;
  }
  espacio(alto: number) { if (this.y - alto < 40) this.nueva(); }
  lineas(texto: string, tam: number, ancho: number, font = this.f) {
    const out: string[] = [];
    let actual = '';
    for (const p of limpio(texto).split(/\s+/)) {
      const prueba = actual ? `${actual} ${p}` : p;
      if (font.widthOfTextAtSize(prueba, tam) > ancho && actual) { out.push(actual); actual = p; } else actual = prueba;
    }
    if (actual) out.push(actual);
    return out.length ? out : [''];
  }
  seccion(t: string) {
    this.espacio(30);
    this.y -= 6;
    this.page.drawText(limpio(t).toUpperCase(), { x: this.M, y: this.y, size: 9, font: this.fb, color: VIOLETA });
    this.page.drawLine({ start: { x: this.M, y: this.y - 4 }, end: { x: this.W - this.M, y: this.y - 4 }, thickness: 0.6, color: VIOLETA });
    this.y -= 18;
  }
  campo(k: string, v: unknown) {
    const ls = this.lineas(String(v ?? '-') || '-', 9, this.W - 2 * this.M - 130);
    this.espacio(ls.length * 12);
    this.page.drawText(limpio(k), { x: this.M, y: this.y, size: 9, font: this.fb, color: GRIS });
    for (const l of ls) { this.page.drawText(l, { x: this.M + 130, y: this.y, size: 9, font: this.f }); this.y -= 12; }
  }
  parrafo(t: string, tam = 9, color = rgb(0, 0, 0), sangria = 0) {
    for (const l of this.lineas(t, tam, this.W - 2 * this.M - sangria)) {
      this.espacio(tam + 3);
      this.page.drawText(l, { x: this.M + sangria, y: this.y, size: tam, font: this.f, color });
      this.y -= tam + 3;
    }
  }
}

/**
 * Expediente de un envío para un reclamo, el seguro o un abogado: datos del envío, comercio,
 * pago, ruta, conductor y vehículo, cada evento con hora y GPS, reclamos, condiciones aceptadas
 * (con su huella) y las fotos de evidencia. Solo admin (lo controla pe_expediente).
 */
export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  if (!/^[0-9a-f-]{36}$/i.test(params.id)) return NextResponse.json({ error: 'Envío inválido' }, { status: 400 });
  const supabase = crearClienteServidor();
  const { data, error } = await supabase.rpc('pe_expediente', { p_envio: params.id });
  if (error || !data) return NextResponse.json({ error: error?.message ?? 'No encontrado' }, { status: 403 });
  const x = data as Expediente;
  const e = x.envio;

  const pdf = await PDFDocument.create();
  pdf.setTitle(`Expediente ${limpio(e.codigo)}`);
  const f = await pdf.embedFont(StandardFonts.Helvetica);
  const fb = await pdf.embedFont(StandardFonts.HelveticaBold);
  const h = new Hoja(pdf, f, fb, `EXPEDIENTE ${limpio(e.codigo)}`);

  h.parrafo(`Generado el ${hora(x.generado_en)} (hora de Asuncion). Copia fiel de los registros de la plataforma; los eventos no se pueden modificar una vez creados.`, 8, GRIS);
  if (e.prueba) h.parrafo('ENVIO DE PRUEBA: sin mercaderia real.', 9, rgb(0.8, 0.3, 0));

  h.seccion('Envio');
  h.campo('Codigo', e.codigo);
  h.campo('Estado', e.estado);
  h.campo('Creado', hora(e.creado_en));
  h.campo('Contenido', `${limpio(e.contenido)} · ${e.cantidad ?? 1} bulto(s) · ${e.peso_kg ?? '-'} kg${e.fragil ? ' · fragil' : ''}`);
  h.campo('Valor declarado', gs(e.valor_declarado_gs));
  h.campo('Tarifa', gs(e.tarifa_gs));
  h.campo('Retiro', `${limpio(e.retiro_direccion)} · ${limpio(e.retiro_fecha)}`);
  h.campo('Destinatario', `${limpio(e.dest_nombre)} · ${limpio(e.dest_telefono)}`);
  h.campo('Destino', `${limpio(e.dest_direccion)}, ${limpio(e.dest_ciudad)}${e.dest_referencia ? ' · ' + limpio(e.dest_referencia) : ''}`);
  if (e.dest_lat != null) h.campo('Ubicacion destino', `${e.dest_lat}, ${e.dest_lng}`);
  h.campo('Distancia', `${e.distancia_km ?? '-'} km (${limpio(e.distancia_fuente) || '-'})`);
  if (e.entregado_en) h.campo('Entregado', hora(e.entregado_en));
  if (e.motivo_fallida) h.campo('Motivo no entregado', e.motivo_fallida);
  h.campo('Intentos de codigo', e.intentos_codigo ?? 0);

  if (x.comercio) {
    h.seccion('Comercio (remitente)');
    h.campo('Nombre', x.comercio.nombre);
    h.campo('Razon social / RUC', `${limpio(x.comercio.razon_social) || '-'} · ${limpio(x.comercio.ruc) || '-'}`);
    h.campo('Contacto', `${limpio(x.comercio.telefono)} ${limpio(x.comercio.email)}`);
  }
  if (x.pago) {
    h.seccion('Pago');
    h.campo('Referencia', x.pago.referencia);
    h.campo('Monto', gs(x.pago.monto_gs));
    h.campo('Estado', x.pago.estado);
    h.campo('Operacion banco', x.pago.referencia_banco);
    h.campo('Acreditado', hora(x.pago.acreditado_en));
  }
  if (x.ruta) {
    h.seccion('Ruta');
    h.campo('Codigo', `${limpio(x.ruta.codigo)} · ${limpio(x.ruta.fecha)} ${limpio(x.ruta.bloque)} · ${x.ruta.km ?? '-'} km`);
    h.campo('Estado', x.ruta.estado);
    h.campo('Aceptada / iniciada', `${hora(x.ruta.aceptada_en)} / ${hora(x.ruta.iniciada_en)}`);
    h.campo('Finalizada', hora(x.ruta.finalizada_en));
  }
  if (x.conductor) {
    h.seccion('Conductor');
    h.campo('Nombre', x.conductor.nombre);
    h.campo('Cedula / telefono', `${limpio(x.conductor.cedula)} · ${limpio(x.conductor.telefono)}`);
    h.campo('Nivel', x.conductor.nivel);
    h.campo('Vehiculo', `${limpio(x.conductor.vehiculo)} · ${limpio(x.conductor.matricula)}`);
  }

  h.seccion(`Eventos (${x.eventos.length})`);
  for (const ev of x.eventos) {
    const gps = ev.lat != null ? ` · GPS ${Number(ev.lat).toFixed(5)}, ${Number(ev.lng).toFixed(5)}` : '';
    h.espacio(26);
    h.page.drawText(hora(ev.cuando), { x: h.M, y: h.y, size: 8.5, font: fb });
    h.page.drawText(limpio(`${ev.tipo}${ev.estado ? ' -> ' + ev.estado : ''} · ${ev.actor}${gps}${ev.evidencia?.length ? ` · ${ev.evidencia.length} foto(s)` : ''}`), { x: h.M + 110, y: h.y, size: 8.5, font: f });
    h.y -= 11;
    if (ev.nota) h.parrafo(ev.nota, 8.5, GRIS, 110);
    h.y -= 2;
  }

  if (x.siniestros.length) {
    h.seccion('Reclamos');
    for (const s of x.siniestros) {
      h.campo(String(s.codigo), `${limpio(s.tipo)} · ${limpio(s.estado)} · reclamado ${gs(s.monto_reclamado_gs)} · reportado por ${limpio(s.reportado_por)} el ${hora(s.creado_en)}`);
      h.parrafo(String(s.descripcion ?? ''), 8.5, GRIS, 130);
      if (s.estado === 'pagado' || s.estado === 'rechazado')
        h.parrafo(`Resolucion: ${limpio(s.resolucion) || '-'}${s.estado === 'pagado' ? ` · pagado ${gs(s.monto_pagado_gs)} desde ${limpio(s.pagado_desde)} · op. ${limpio(s.referencia_pago)}` : ''}`, 8.5, rgb(0, 0, 0), 130);
    }
  }

  if (x.aceptaciones.length) {
    h.seccion('Condiciones aceptadas');
    for (const a of x.aceptaciones) h.campo(`${a.documento} v${a.version}`, `${hora(a.cuando)} · IP ${a.ip ?? '-'} · huella ${a.hash}`);
  }

  // Fotos: evidencias de los eventos + fotos de los reclamos. Si una no se puede leer, se lista igual.
  const fotos = [
    ...((e.fotos as string[]) ?? []).map((r) => ({ r, t: 'Foto del paquete (comercio)' })),
    ...((e.respaldo_valor as string[]) ?? []).map((r) => ({ r, t: 'Respaldo del valor declarado' })),
    ...x.eventos.flatMap((ev) => (ev.evidencia ?? []).map((r) => ({ r, t: `${hora(ev.cuando)} · ${ev.tipo}` }))),
    ...x.siniestros.flatMap((s) => ((s.fotos as string[]) ?? []).map((r) => ({ r, t: `Reclamo ${limpio(s.codigo)}` }))),
  ].slice(0, 20);
  if (fotos.length) {
    h.seccion(`Fotos (${fotos.length})`);
    for (const { r, t } of fotos) {
      const { data: blob } = await supabase.storage.from('envios').download(r);
      let img = null;
      if (blob) {
        const b = new Uint8Array(await blob.arrayBuffer());
        try { img = b[0] === 0x89 ? await pdf.embedPng(b) : await pdf.embedJpg(b); } catch { img = null; }
      }
      if (!img) { h.parrafo(`${t} · ${r} (no se pudo leer la imagen)`, 8, GRIS); continue; }
      const esc = Math.min(240 / img.width, 200 / img.height, 1);
      h.espacio(img.height * esc + 16);
      h.page.drawText(limpio(t), { x: h.M, y: h.y, size: 8, font: fb });
      h.y -= 4 + img.height * esc;
      h.page.drawImage(img, { x: h.M, y: h.y, width: img.width * esc, height: img.height * esc });
      h.y -= 12;
    }
  }

  const bytes = await pdf.save();
  return new NextResponse(Buffer.from(bytes), {
    headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="expediente-${limpio(e.codigo)}.pdf"`, 'Cache-Control': 'no-store' },
  });
}
