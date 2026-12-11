'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Loader2, Paperclip } from 'lucide-react';
import { crearClienteNavegador } from '@/lib/supabase/client';
import { comprimirImagen, idAleatorio } from '@/lib/imagen';
import { CAJA, CATEGORIAS_FINANZAS, type Movimiento } from '@/lib/finanzas';
import { gs, parseGs } from '@/lib/format';
import { Aviso } from '@/components/ui/Aviso';
import { guardarMovimiento } from './actions';

export function FormMovimiento({
  usuarioId,
  socios,
  hoy,
  inicial,
  cambioSugerido,
}: {
  usuarioId: string;
  socios: string[];
  hoy: string;
  inicial?: Movimiento | null;
  cambioSugerido: number;
}) {
  const router = useRouter();
  const [tipo, setTipo] = useState<'ingreso' | 'egreso'>(inicial?.tipo ?? 'egreso');
  const [fecha, setFecha] = useState(inicial?.fecha ?? hoy);
  const [concepto, setConcepto] = useState(inicial?.concepto ?? '');
  const [categoria, setCategoria] = useState(inicial?.categoria ?? 'infraestructura');
  const [enUsd, setEnUsd] = useState(!!inicial?.monto_usd);
  const [usd, setUsd] = useState(inicial?.monto_usd ? String(inicial.monto_usd) : '');
  const [cambio, setCambio] = useState(String(inicial?.cambio_gs ?? cambioSugerido));
  const [montoGs, setMontoGs] = useState(inicial && !inicial.monto_usd ? String(inicial.monto_gs) : '');
  const [persona, setPersona] = useState(inicial?.persona ?? socios[0] ?? CAJA);
  const [nota, setNota] = useState(inicial?.nota ?? '');
  const [frecuencia, setFrecuencia] = useState<'unica' | 'mensual'>(inicial?.frecuencia ?? 'unica');
  const [archivo, setArchivo] = useState<File | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');

  const usdNum = Number(usd.replace(',', '.')) || 0;
  const cambioNum = Number(cambio.replace(/\./g, '').replace(',', '.')) || 0;
  const totalGs = enUsd ? Math.round(usdNum * cambioNum) : parseGs(montoGs);
  const personas = [...socios, CAJA];

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setEnviando(true);
    try {
      let comprobante_path = inicial?.comprobante_path ?? null;
      if (archivo) {
        const supabase = crearClienteNavegador();
        const esPdf = archivo.type === 'application/pdf';
        const blob = esPdf ? archivo : await comprimirImagen(archivo, 1800, 0.85);
        const path = `${usuarioId}/finanzas-${idAleatorio()}.${esPdf ? 'pdf' : 'jpg'}`;
        const { error: errSubida } = await supabase.storage
          .from('comprobantes')
          .upload(path, blob, { contentType: esPdf ? 'application/pdf' : 'image/jpeg' });
        if (errSubida) throw new Error('No pudimos subir el comprobante: ' + errSubida.message);
        comprobante_path = path;
      }
      const r = await guardarMovimiento({
        id: inicial?.id,
        fecha,
        tipo,
        categoria,
        concepto,
        monto_gs: totalGs,
        monto_usd: enUsd ? usdNum : null,
        cambio_gs: enUsd ? cambioNum : null,
        persona,
        nota,
        frecuencia,
        comprobante_path,
      });
      if (r.error) throw new Error(r.error);
      if (!inicial) {
        setConcepto('');
        setMontoGs('');
        setUsd('');
        setNota('');
        setArchivo(null);
      }
      router.replace('/admin/finanzas?guardado=1');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Algo salió mal');
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form onSubmit={enviar} className="tarjeta space-y-4 p-5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-extrabold text-violeta">{inicial ? 'Editar movimiento' : 'Cargar movimiento'}</h2>
        {inicial && (
          <Link href="/admin/finanzas" className="text-sm font-semibold text-carbon-500 underline">
            Cancelar
          </Link>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2">
        {(['egreso', 'ingreso'] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => {
              setTipo(t);
              if (t === 'ingreso' && categoria === 'infraestructura') setCategoria('venta');
              if (t === 'egreso' && (categoria === 'venta' || categoria === 'aporte')) setCategoria('infraestructura');
            }}
            className={`btn h-11 ${tipo === t ? (t === 'egreso' ? 'bg-error-bg text-error ring-2 ring-error/40' : 'bg-ok-bg text-ok ring-2 ring-ok/40') : 'border border-carbon/15 text-carbon-500'}`}
          >
            {t === 'egreso' ? 'Egreso (gasto)' : 'Ingreso'}
          </button>
        ))}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="etiqueta-campo">Concepto</span>
          <input className="campo" value={concepto} onChange={(e) => setConcepto(e.target.value)} placeholder="Ej.: Vercel Pro, diciembre" maxLength={120} required />
        </label>
        <label className="block">
          <span className="etiqueta-campo">Fecha</span>
          <input type="date" className="campo" value={fecha} onChange={(e) => setFecha(e.target.value)} required />
        </label>
        <label className="block">
          <span className="etiqueta-campo">Categoría</span>
          <select className="campo" value={categoria} onChange={(e) => setCategoria(e.target.value)}>
            {CATEGORIAS_FINANZAS.map((c) => (
              <option key={c.valor} value={c.valor}>{c.nombre}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="etiqueta-campo">{tipo === 'egreso' ? '¿Quién lo pagó?' : '¿Quién recibió la plata?'}</span>
          <select className="campo" value={persona} onChange={(e) => setPersona(e.target.value)}>
            {personas.map((p) => (
              <option key={p} value={p}>{p === CAJA ? 'Caja de Pasamanos' : p}</option>
            ))}
          </select>
        </label>
      </div>

      <div>
        <span className="etiqueta-campo">¿Se repite?</span>
        <div className="grid grid-cols-2 gap-2 text-sm">
          <button type="button" onClick={() => setFrecuencia('unica')} className={`chip justify-center ${frecuencia === 'unica' ? 'chip-activo' : ''}`}>Una sola vez</button>
          <button type="button" onClick={() => setFrecuencia('mensual')} className={`chip justify-center ${frecuencia === 'mensual' ? 'chip-activo' : ''}`}>Todos los meses</button>
        </div>
        {frecuencia === 'mensual' && <p className="mt-1 text-[12px] text-carbon-500">Cada mes te recordamos cargarlo de nuevo, con un toque.</p>}
      </div>

      <div className="space-y-2">
        <div className="flex gap-2 text-sm">
          <button type="button" onClick={() => setEnUsd(false)} className={`chip ${!enUsd ? 'chip-activo' : ''}`}>En guaraníes</button>
          <button type="button" onClick={() => setEnUsd(true)} className={`chip ${enUsd ? 'chip-activo' : ''}`}>En dólares</button>
        </div>
        {enUsd ? (
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="etiqueta-campo">Monto en USD</span>
              <input className="campo" inputMode="decimal" value={usd} onChange={(e) => setUsd(e.target.value)} placeholder="30" />
            </label>
            <label className="block">
              <span className="etiqueta-campo">Cambio (Gs por USD)</span>
              <input className="campo" inputMode="numeric" value={cambio} onChange={(e) => setCambio(e.target.value)} />
            </label>
          </div>
        ) : (
          <label className="block">
            <span className="etiqueta-campo">Monto en Gs</span>
            <input className="campo" inputMode="numeric" value={montoGs} onChange={(e) => setMontoGs(e.target.value)} placeholder="150.000" />
          </label>
        )}
        <p className="text-sm text-carbon-500">
          Se registra como <b className="text-violeta">{gs(totalGs)}</b>
        </p>
      </div>

      <label className="block">
        <span className="etiqueta-campo">Nota (opcional)</span>
        <input className="campo" value={nota} onChange={(e) => setNota(e.target.value)} maxLength={300} placeholder="Ej.: pagado con tarjeta de Ángel" />
      </label>

      <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-violeta">
        <Paperclip className="h-4 w-4" />
        {archivo ? archivo.name : inicial?.comprobante_path ? 'Cambiar comprobante' : 'Adjuntar comprobante (foto o PDF, opcional)'}
        <input type="file" accept="image/*,application/pdf" className="hidden" onChange={(e) => setArchivo(e.target.files?.[0] ?? null)} />
      </label>

      {error && <Aviso tipo="error">{error}</Aviso>}

      <button className="btn-primario h-12 w-full" disabled={enviando || totalGs <= 0}>
        {enviando ? <Loader2 className="h-5 w-5 animate-spin" /> : inicial ? 'Guardar cambios' : 'Guardar movimiento'}
      </button>
    </form>
  );
}
