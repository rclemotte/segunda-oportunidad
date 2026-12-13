'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Download, Loader2 } from 'lucide-react';
import { leerPlanilla } from '@/lib/hojaCalculo';
import { coordsDeLink } from '@/lib/envios';
import { DECLARACION_TEXTO, DECLARACION_VERSION, type CategoriaPe } from '@/lib/enviosPropios';
import { Aviso } from '@/components/ui/Aviso';
import { crearVarios } from '../actions';

const COLUMNAS = ['pedido', 'nombre', 'celular', 'direccion', 'ciudad', 'referencia', 'ubicacion', 'contenido', 'categoria', 'cantidad', 'valor', 'peso_kg', 'largo_cm', 'ancho_cm', 'alto_cm', 'fecha_retiro', 'fragil'];
const EJEMPLO = ['1043', 'Ana Gómez', '0981 123 456', 'Mcal. López 1234', 'Asunción', 'Portón negro', 'https://maps.google.com/?q=-25.29,-57.58', '2 remeras', 'ropa', '2', '150000', '0.8', '30', '25', '8', '', 'no'];

function normal(s: string) {
  return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z_]/g, '');
}

function fechaIso(v: string) {
  const m = v.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
  return new Date(Date.now() + 86400000).toISOString().slice(0, 10);
}

function coords(v: string) {
  const c = coordsDeLink(v);
  if (c) return c;
  const m = v.match(/(-?\d+\.\d+)\s*[,;]\s*(-?\d+\.\d+)/);
  return m ? { lat: Number(m[1]), lng: Number(m[2]) } : null;
}

type Fila = Record<string, unknown> & { _fila: number };

export function Importador({ categorias }: { categorias: CategoriaPe[] }) {
  const [filas, setFilas] = useState<Fila[]>([]);
  const [error, setError] = useState('');
  const [acepta, setAcepta] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [resultado, setResultado] = useState<{ fila: number; ok: boolean; texto: string }[] | null>(null);

  async function leer(f: File | undefined) {
    if (!f) return;
    setError('');
    setResultado(null);
    try {
      const t = await leerPlanilla(f);
      const cab = (t[0] ?? []).map(normal);
      const idx = (k: string) => cab.findIndex((c) => c === normal(k) || c.startsWith(normal(k).split('_')[0]));
      const faltan = ['nombre', 'celular', 'contenido', 'valor', 'peso_kg'].filter((k) => idx(k) < 0);
      if (faltan.length) throw new Error(`Faltan columnas: ${faltan.join(', ')}. Usá la plantilla.`);
      const val = (r: string[], k: string) => (idx(k) >= 0 ? (r[idx(k)] ?? '').trim() : '');
      const num = (s: string) => Number(s.replace(/\./g, '').replace(',', '.')) || 0;
      const dec = (s: string) => Number(s.replace(',', '.')) || 0;
      const lista: Fila[] = t.slice(1).filter((r) => r.some((x) => x.trim())).map((r, i) => {
        const c = coords(val(r, 'ubicacion'));
        const cat = normal(val(r, 'categoria'));
        return {
          _fila: i + 2,
          pedido_externo: val(r, 'pedido'),
          dest_nombre: val(r, 'nombre'),
          dest_telefono: val(r, 'celular'),
          dest_direccion: val(r, 'direccion'),
          dest_ciudad: val(r, 'ciudad'),
          dest_referencia: val(r, 'referencia'),
          dest_lat: c?.lat ?? null,
          dest_lng: c?.lng ?? null,
          contenido: val(r, 'contenido'),
          categoria: categorias.find((x) => x.id === cat || normal(x.nombre).startsWith(cat))?.id ?? cat ?? 'ropa',
          cantidad: num(val(r, 'cantidad')) || 1,
          valor_declarado_gs: num(val(r, 'valor')),
          peso_kg: dec(val(r, 'peso_kg')),
          largo_cm: dec(val(r, 'largo_cm')),
          ancho_cm: dec(val(r, 'ancho_cm')),
          alto_cm: dec(val(r, 'alto_cm')),
          retiro_fecha: fechaIso(val(r, 'fecha_retiro')),
          fragil: /^s/i.test(val(r, 'fragil')),
        };
      });
      if (!lista.length) throw new Error('La planilla no tiene filas.');
      if (lista.length > 200) throw new Error('Máximo 200 envíos por planilla.');
      setFilas(lista);
    } catch (e) {
      setFilas([]);
      setError((e as Error).message);
    }
  }

  async function cargar() {
    if (!acepta) return setError('Tenés que aceptar la declaración de contenido.');
    setError('');
    setEnviando(true);
    const r = await crearVarios(filas.map(({ _fila, ...f }) => ({ ...f, declaracion_version: DECLARACION_VERSION, acepta_declaracion: true })));
    setEnviando(false);
    setResultado(r.resultados.map((x, i) => ({ fila: filas[i]._fila, ok: !x.error, texto: x.error ?? x.aviso ?? 'Cargado y cotizado' })));
  }

  const plantilla = () => {
    const csv = [COLUMNAS.join(';'), EJEMPLO.join(';')].join('\n');
    const url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'plantilla-envios-pasamanos.csv';
    a.click();
  };

  return (
    <div className="space-y-4">
      <section className="tarjeta space-y-3 p-5 text-sm">
        <p>Subí un Excel (.xlsx) o CSV con un envío por fila. La primera fila tiene que tener los títulos de la plantilla.</p>
        <p className="text-carbon-500">
          Columna <b>ubicacion</b>: link de Google Maps o “latitud, longitud”. Si la dejás vacía, el envío queda esperando que el destinatario marque su ubicación con el enlace.
          Categorías: {categorias.map((c) => c.id).join(', ')}. Fecha de retiro: dd/mm/aaaa (vacía = mañana).
        </p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-secundario h-11 px-4" onClick={plantilla}><Download className="h-4 w-4" /> Descargar plantilla</button>
          <label className="btn-primario h-11 cursor-pointer px-4">
            Elegir planilla
            <input type="file" accept=".csv,.xlsx,text/csv" className="hidden" onChange={(e) => leer(e.target.files?.[0])} />
          </label>
        </div>
      </section>
      {error && <Aviso tipo="error">{error}</Aviso>}
      {filas.length > 0 && !resultado && (
        <section className="tarjeta space-y-3 overflow-x-auto p-5 text-sm">
          <h2 className="font-extrabold text-violeta">{filas.length} envíos para cargar</h2>
          <table className="w-full min-w-[640px]">
            <thead><tr className="text-left text-[12px] text-carbon-500"><th>Fila</th><th>Destinatario</th><th>Contenido</th><th>Valor</th><th>Ubicación</th></tr></thead>
            <tbody>
              {filas.slice(0, 50).map((f) => (
                <tr key={f._fila} className="border-t border-carbon/5">
                  <td className="py-1">{f._fila}</td>
                  <td>{String(f.dest_nombre)} · {String(f.dest_telefono)}</td>
                  <td>{String(f.contenido)}</td>
                  <td>{Number(f.valor_declarado_gs).toLocaleString('es-PY')}</td>
                  <td>{f.dest_lat != null ? 'Sí' : <span className="text-alerta">La marca el destinatario</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <ul className="list-disc space-y-0.5 pl-5 text-[13px]">{DECLARACION_TEXTO.map((t) => <li key={t}>{t}</li>)}</ul>
          <label className="flex items-start gap-2 font-semibold">
            <input type="checkbox" className="mt-1" checked={acepta} onChange={(e) => setAcepta(e.target.checked)} />
            Declaro que lo anterior es cierto para todos los envíos de la planilla.
          </label>
          <button type="button" className="btn-lima h-12 px-6" disabled={enviando} onClick={cargar}>
            {enviando ? <Loader2 className="h-5 w-5 animate-spin" /> : `Cargar ${filas.length} envíos`}
          </button>
        </section>
      )}
      {resultado && (
        <section className="tarjeta space-y-2 p-5 text-sm">
          <h2 className="font-extrabold text-violeta">
            {resultado.filter((r) => r.ok).length} cargados · {resultado.filter((r) => !r.ok).length} con error
          </h2>
          <ul className="space-y-1">
            {resultado.map((r) => (
              <li key={r.fila} className={r.ok ? 'text-ok' : 'text-error'}>Fila {r.fila}: {r.texto}</li>
            ))}
          </ul>
          <Link href="/envios/comercio/envios" className="btn-primario h-11 px-4">Ver mis envíos</Link>
        </section>
      )}
    </div>
  );
}
