'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { ORIGEN_PAGO_SINIESTRO } from '@/lib/enviosPropios';
import { resolverSiniestro } from '../actions';

/** Cerrar un reclamo: pagarlo (monto, de dónde sale, número de operación) o rechazarlo. */
export function Resolver({ id, reclamado }: { id: string; reclamado: number }) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const [estado, setEstado] = useState<'pagado' | 'rechazado'>('pagado');
  const [monto, setMonto] = useState(String(reclamado || ''));
  const [desde, setDesde] = useState('reserva');
  const [ref, setRef] = useState('');
  const [texto, setTexto] = useState('');
  const [error, setError] = useState('');
  const [pendiente, start] = useTransition();

  if (!abierto) return <button className="btn-secundario h-9 px-3 text-[12px]" onClick={() => setAbierto(true)}>Resolver</button>;
  return (
    <div className="space-y-2 rounded-xl bg-lavanda p-3 text-left text-[13px]">
      <div className="flex gap-3">
        <label className="flex items-center gap-1"><input type="radio" checked={estado === 'pagado'} onChange={() => setEstado('pagado')} /> Pagar</label>
        <label className="flex items-center gap-1"><input type="radio" checked={estado === 'rechazado'} onChange={() => setEstado('rechazado')} /> Rechazar</label>
      </div>
      {estado === 'pagado' && (
        <>
          <input className="campo h-9" inputMode="numeric" placeholder="Monto pagado (Gs)" value={monto} onChange={(e) => setMonto(e.target.value)} />
          <select className="campo h-9" value={desde} onChange={(e) => setDesde(e.target.value)}>
            {Object.entries(ORIGEN_PAGO_SINIESTRO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <input className="campo h-9" placeholder="Número de operación" value={ref} onChange={(e) => setRef(e.target.value)} />
        </>
      )}
      <textarea className="campo min-h-[60px]" placeholder="Resolución (se la mostramos al comercio)" value={texto} onChange={(e) => setTexto(e.target.value)} />
      {error && <p className="font-semibold text-error">{error}</p>}
      <div className="flex gap-2">
        <button className="btn-secundario h-9 px-3" onClick={() => setAbierto(false)}>Cancelar</button>
        <button className="btn-primario h-9 flex-1" disabled={pendiente} onClick={() => start(async () => {
          const r = await resolverSiniestro(id, estado, texto, monto, desde, ref);
          if (r.error) setError(r.error);
          else setAbierto(false);
          router.refresh();
        })}>{pendiente ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Guardar'}</button>
      </div>
    </div>
  );
}
