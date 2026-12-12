'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, Upload } from 'lucide-react';
import { parseGs } from '@/lib/format';
import { cargarFactura } from '../../actions';

/** Lee "código;monto" por renglón (CSV o pegado de Excel). Acepta ; , o tabulación y salta el encabezado. */
function leerLineas(texto: string) {
  return texto
    .split(/\r?\n/)
    .map((l) => l.split(/[;\t,]/).map((c) => c.trim().replace(/^"|"$/g, '')))
    .filter((c) => c[0] && /\d/.test(c[0]) && !/c[oó]digo/i.test(c[0]))
    .map((c) => ({ codigo: c[0].toUpperCase(), monto: c.slice(1).reverse().find((x) => /\d/.test(x)) ?? '' }));
}

export function CargarFactura({ desde, hasta }: { desde: string; hasta: string }) {
  const router = useRouter();
  const [numero, setNumero] = useState('');
  const [d, setD] = useState(desde);
  const [h, setH] = useState(hasta);
  const [monto, setMonto] = useState('');
  const [texto, setTexto] = useState('');
  const [nota, setNota] = useState('');
  const [msj, setMsj] = useState('');
  const [pendiente, start] = useTransition();
  const lineas = leerLineas(texto);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        setMsj('');
        start(async () => {
          const r = await cargarFactura(numero, d, h, parseGs(monto), lineas, nota);
          if (r.error) setMsj(r.error);
          else {
            setMsj(r.estado === 'conciliada' ? 'Factura conciliada: coincide todo.' : 'Factura cargada con diferencias: revisalas abajo.');
            setNumero(''); setMonto(''); setTexto(''); setNota('');
          }
          router.refresh();
        });
      }}
      className="grid gap-3 text-sm sm:grid-cols-4"
    >
      <label><span className="etiqueta-campo">N° de factura</span><input className="campo" value={numero} onChange={(e) => setNumero(e.target.value)} placeholder="001-001-0001234" required /></label>
      <label><span className="etiqueta-campo">Desde</span><input type="date" className="campo" value={d} onChange={(e) => setD(e.target.value)} required /></label>
      <label><span className="etiqueta-campo">Hasta</span><input type="date" className="campo" value={h} onChange={(e) => setH(e.target.value)} required /></label>
      <label><span className="etiqueta-campo">Total facturado (Gs)</span><input className="campo" inputMode="numeric" value={monto} onChange={(e) => setMonto(e.target.value)} placeholder="Ej. 1.050.000" required /></label>
      <label className="sm:col-span-4">
        <span className="etiqueta-campo">Detalle de la factura (opcional): un envío por renglón, código PM o guía y monto</span>
        <textarea className="campo min-h-[96px] font-mono text-[13px]" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder={'PM001024;35000\nPM001029;35000\nME-884390;45000'} />
      </label>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-4">
        <label className="chip cursor-pointer gap-1">
          <Upload className="h-4 w-4" /> Subir CSV
          <input type="file" accept=".csv,.txt" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setTexto(await f.text()); }} />
        </label>
        <span className="text-carbon-500">
          {lineas.length ? `${lineas.length} envíos leídos.` : 'Sin detalle: se toman todos los envíos retirados en el período, a la tarifa acordada.'}
        </span>
        <input className="campo h-10 min-w-0 flex-1" value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Nota (opcional)" />
        <button className="btn-primario h-11 px-5" disabled={pendiente}>{pendiente && <Loader2 className="h-4 w-4 animate-spin" />} Cargar y conciliar</button>
      </div>
      {msj && <p className="font-bold text-violeta sm:col-span-4">{msj}</p>}
    </form>
  );
}
