'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { CheckCircle2, Loader2, Upload, XCircle } from 'lucide-react';
import { ESTADOS_ENVIO } from '@/lib/envios';
import { importarEstados, type FilaImportada } from '../actions';

const sinTildes = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const POR_NOMBRE: Record<string, string> = Object.fromEntries(
  Object.entries(ESTADOS_ENVIO).flatMap(([k, v]) => [[sinTildes(k), k], [sinTildes(v.nombre), k]]),
);

function partirLinea(linea: string, sep: string) {
  const out: string[] = [];
  let cur = '';
  let comillas = false;
  for (let i = 0; i < linea.length; i++) {
    const c = linea[i];
    if (comillas) {
      if (c === '"' && linea[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') comillas = false;
      else cur += c;
    } else if (c === '"') comillas = true;
    else if (c === sep) { out.push(cur); cur = ''; }
    else cur += c;
  }
  out.push(cur);
  return out.map((x) => x.trim());
}

export function leerCsv(texto: string): { filas: FilaImportada[]; error?: string } {
  const lineas = texto.replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim());
  if (lineas.length < 2) return { filas: [], error: 'El archivo está vacío' };
  const sep = (lineas[0].match(/;/g)?.length ?? 0) >= (lineas[0].match(/,/g)?.length ?? 0) ? ';' : ',';
  const cab = partirLinea(lineas[0], sep).map(sinTildes);
  const i = { codigo: cab.indexOf('codigo'), guia: cab.indexOf('guia'), estado: cab.indexOf('estado'), nota: cab.indexOf('nota') };
  if (i.codigo < 0 && i.guia < 0) return { filas: [], error: 'Falta la columna "codigo" o "guia"' };
  const filas: FilaImportada[] = [];
  for (const l of lineas.slice(1)) {
    const c = partirLinea(l, sep);
    const estadoTxt = i.estado >= 0 ? c[i.estado] ?? '' : '';
    const estado = estadoTxt ? POR_NOMBRE[sinTildes(estadoTxt)] ?? estadoTxt : '';
    const fila: FilaImportada = {
      codigo: i.codigo >= 0 ? c[i.codigo]?.replace(/^'/, '') : undefined,
      guia: i.guia >= 0 ? c[i.guia]?.replace(/^'/, '') : undefined,
      estado: estado || undefined,
      nota: i.nota >= 0 ? c[i.nota] || undefined : undefined,
    };
    if ((fila.codigo || fila.guia) && (fila.estado || fila.guia)) filas.push(fila);
  }
  return { filas };
}

export function Importador() {
  const router = useRouter();
  const [filas, setFilas] = useState<FilaImportada[]>([]);
  const [error, setError] = useState('');
  const [res, setRes] = useState<{ fila: FilaImportada; ok: boolean; resultado: string }[] | null>(null);
  const [pendiente, start] = useTransition();

  async function elegir(f: File | undefined) {
    setRes(null);
    setError('');
    if (!f) return;
    const r = leerCsv(await f.text());
    if (r.error) setError(r.error);
    else if (r.filas.some((x) => x.estado === 'entregado')) setError('"Entregado" no se importa: marcalo en el panel con foto o con el código del comprador.');
    setFilas(r.filas.filter((x) => x.estado !== 'entregado'));
  }

  return (
    <div className="space-y-3">
      <label className="btn-secundario h-11 cursor-pointer px-4">
        <Upload className="h-4 w-4" /> Elegir CSV
        <input type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => elegir(e.target.files?.[0])} />
      </label>
      {error && <p className="text-error">{error}</p>}
      {filas.length > 0 && !res && (
        <div>
          <p className="font-bold">{filas.length} fila(s) para actualizar</p>
          <ul className="mt-1 max-h-48 overflow-auto rounded-xl bg-fondo p-2 font-mono text-[12px]">
            {filas.slice(0, 100).map((f, i) => (
              <li key={i}>{f.codigo || f.guia} → {f.estado ? ESTADOS_ENVIO[f.estado]?.nombre ?? f.estado : '(solo guía)'}{f.nota ? ` · ${f.nota}` : ''}</li>
            ))}
          </ul>
          <button
            type="button"
            disabled={pendiente}
            onClick={() =>
              start(async () => {
                const r = await importarEstados(filas);
                if (r.error) setError(r.error);
                else setRes(r.data ?? []);
                router.refresh();
              })
            }
            className="btn-primario mt-2 h-11 px-4"
          >
            {pendiente && <Loader2 className="h-4 w-4 animate-spin" />} Importar
          </button>
        </div>
      )}
      {res && (
        <div>
          <p className="font-bold">
            {res.filter((r) => r.ok && r.resultado === 'ok').length} actualizados · {res.filter((r) => r.resultado === 'sin_cambios').length} sin cambios · {res.filter((r) => !r.ok).length} con error
          </p>
          <ul className="mt-1 max-h-60 overflow-auto rounded-xl bg-fondo p-2 text-[12px]">
            {res.map((r, i) => (
              <li key={i} className="flex items-center gap-1">
                {r.ok ? <CheckCircle2 className="h-3.5 w-3.5 text-ok" /> : <XCircle className="h-3.5 w-3.5 text-error" />}
                <span className="font-mono">{r.fila.codigo || r.fila.guia}</span> · {r.ok ? (r.resultado === 'sin_cambios' ? 'ya estaba así' : 'listo') : r.resultado}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
