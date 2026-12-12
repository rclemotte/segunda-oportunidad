'use client';

/**
 * Lee una planilla en el navegador: CSV (separado por ; o ,) o Excel .xlsx (primera hoja).
 * Sin librerías: el .xlsx es un ZIP con XML adentro; se descomprime con DecompressionStream.
 */
export async function leerPlanilla(archivo: File): Promise<string[][]> {
  const nombre = archivo.name.toLowerCase();
  if (nombre.endsWith('.xls')) throw new Error('El formato .xls viejo no se puede leer: en Excel, guardalo como .xlsx o .csv.');
  if (nombre.endsWith('.xlsx')) return leerXlsx(await archivo.arrayBuffer());
  return leerCsv(await archivo.text());
}

export function leerCsv(texto: string): string[][] {
  const t = texto.replace(/^﻿/, '');
  const primera = t.split(/\r?\n/, 1)[0] ?? '';
  const sep = (primera.match(/;/g)?.length ?? 0) >= (primera.match(/,/g)?.length ?? 0) ? ';' : primera.includes('\t') && !primera.includes(',') ? '\t' : ',';
  const filas: string[][] = [];
  let fila: string[] = [];
  let cur = '';
  let comillas = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (comillas) {
      if (c === '"' && t[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') comillas = false;
      else cur += c;
    } else if (c === '"') comillas = true;
    else if (c === sep) { fila.push(cur.trim()); cur = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && t[i + 1] === '\n') i++;
      fila.push(cur.trim()); filas.push(fila); fila = []; cur = '';
    } else cur += c;
  }
  if (cur || fila.length) { fila.push(cur.trim()); filas.push(fila); }
  return filas;
}

type Entrada = { metodo: number; comprimido: number; inicio: number };

function entradasZip(buf: ArrayBuffer): Map<string, Entrada> {
  const v = new DataView(buf);
  let fin = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 66000); i--) {
    if (v.getUint32(i, true) === 0x06054b50) { fin = i; break; }
  }
  if (fin < 0) throw new Error('El archivo no parece un Excel .xlsx válido.');
  const total = v.getUint16(fin + 10, true);
  let p = v.getUint32(fin + 16, true);
  const dec = new TextDecoder();
  const mapa = new Map<string, Entrada>();
  for (let n = 0; n < total; n++) {
    if (v.getUint32(p, true) !== 0x02014b50) break;
    const metodo = v.getUint16(p + 10, true);
    const comprimido = v.getUint32(p + 20, true);
    const largoNombre = v.getUint16(p + 28, true);
    const largoExtra = v.getUint16(p + 30, true);
    const largoComentario = v.getUint16(p + 32, true);
    const local = v.getUint32(p + 42, true);
    const nombre = dec.decode(new Uint8Array(buf, p + 46, largoNombre));
    const inicio = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    mapa.set(nombre, { metodo, comprimido, inicio });
    p += 46 + largoNombre + largoExtra + largoComentario;
  }
  return mapa;
}

async function textoZip(buf: ArrayBuffer, e: Entrada | undefined): Promise<string | null> {
  if (!e) return null;
  const datos = new Uint8Array(buf, e.inicio, e.comprimido);
  if (e.metodo === 0) return new TextDecoder().decode(datos);
  if (e.metodo !== 8) throw new Error('Este Excel usa una compresión que no podemos leer: guardalo como .csv.');
  if (typeof DecompressionStream === 'undefined') throw new Error('Tu navegador no puede abrir Excel: guardalo como .csv y subilo de nuevo.');
  const flujo = new Blob([datos]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return await new Response(flujo).text();
}

function columna(ref: string) {
  const letras = ref.replace(/\d+/g, '');
  let n = 0;
  for (const l of letras) n = n * 26 + (l.charCodeAt(0) - 64);
  return n - 1;
}

export async function leerXlsx(buf: ArrayBuffer): Promise<string[][]> {
  const zip = entradasZip(buf);
  const xml = (t: string) => new DOMParser().parseFromString(t, 'application/xml');
  // Primera hoja según el libro
  let ruta = 'xl/worksheets/sheet1.xml';
  const libro = await textoZip(buf, zip.get('xl/workbook.xml'));
  const rels = await textoZip(buf, zip.get('xl/_rels/workbook.xml.rels'));
  if (libro && rels) {
    const hoja = xml(libro).getElementsByTagName('sheet')[0];
    const rid = hoja?.getAttribute('r:id') ?? hoja?.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
    const rel = Array.from(xml(rels).getElementsByTagName('Relationship')).find((r) => r.getAttribute('Id') === rid);
    const destino = rel?.getAttribute('Target');
    if (destino) ruta = destino.startsWith('/') ? destino.slice(1) : 'xl/' + destino.replace(/^\.\//, '');
  }
  const compartidos: string[] = [];
  const ss = await textoZip(buf, zip.get('xl/sharedStrings.xml'));
  if (ss) {
    for (const si of Array.from(xml(ss).getElementsByTagName('si'))) {
      compartidos.push(Array.from(si.getElementsByTagName('t')).map((t) => t.textContent ?? '').join(''));
    }
  }
  const hojaXml = await textoZip(buf, zip.get(ruta));
  if (!hojaXml) throw new Error('No encontramos la primera hoja del Excel.');
  const filas: string[][] = [];
  for (const row of Array.from(xml(hojaXml).getElementsByTagName('row'))) {
    const fila: string[] = [];
    for (const c of Array.from(row.getElementsByTagName('c'))) {
      const ref = c.getAttribute('r');
      const i = ref ? columna(ref) : fila.length;
      const tipo = c.getAttribute('t');
      const v = c.getElementsByTagName('v')[0]?.textContent ?? '';
      let valor = v;
      if (tipo === 's') valor = compartidos[Number(v)] ?? '';
      else if (tipo === 'inlineStr') valor = Array.from(c.getElementsByTagName('t')).map((t) => t.textContent ?? '').join('');
      else if (tipo === 'b') valor = v === '1' ? 'SI' : 'NO';
      while (fila.length < i) fila.push('');
      fila[i] = valor.trim();
    }
    filas.push(fila);
  }
  return filas;
}
