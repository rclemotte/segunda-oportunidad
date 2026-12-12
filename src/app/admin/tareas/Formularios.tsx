'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { parseGs } from '@/lib/format';
import { COSTO_A_CARGO } from '@/lib/envios';
import { cotizarEnvio, crearDevolucion, marcarReembolso } from '@/app/incidencias/actions';

function useAccion() {
  const router = useRouter();
  const [error, setError] = useState('');
  const [pendiente, start] = useTransition();
  const correr = (fn: () => Promise<{ error?: string }>) => {
    setError('');
    start(async () => {
      const r = await fn();
      if (r.error) setError(r.error);
      router.refresh();
    });
  };
  return { error, pendiente, correr };
}

export function AutorizarDevolucion({ pedidoId }: { pedidoId: string }) {
  const [abierto, setAbierto] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [cargo, setCargo] = useState('vendedor');
  const [reembolso, setReembolso] = useState('');
  const { error, pendiente, correr } = useAccion();
  if (!abierto)
    return (
      <button type="button" onClick={() => setAbierto(true)} className="chip">
        Autorizar devolución
      </button>
    );
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        correr(() => crearDevolucion(pedidoId, motivo, cargo, parseGs(reembolso)));
      }}
      className="mt-2 grid gap-2 rounded-2xl bg-fondo p-3 sm:grid-cols-3"
    >
      <input className="campo sm:col-span-3" value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Motivo (ej. no corresponde a la descripción)" required />
      <label>
        <span className="etiqueta-campo">Costo del envío a cargo de</span>
        <select className="campo" value={cargo} onChange={(e) => setCargo(e.target.value)}>
          {Object.entries(COSTO_A_CARGO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </label>
      <label>
        <span className="etiqueta-campo">Reembolso al comprador (Gs)</span>
        <input className="campo" inputMode="numeric" value={reembolso} onChange={(e) => setReembolso(e.target.value)} placeholder="0" />
      </label>
      <div className="flex items-end gap-2">
        <button className="btn-primario h-11 px-4" disabled={pendiente}>{pendiente && <Loader2 className="h-4 w-4 animate-spin" />} Crear devolución</button>
        <button type="button" className="chip" onClick={() => setAbierto(false)}>Cancelar</button>
      </div>
      {error && <p className="text-error sm:col-span-3">{error}</p>}
    </form>
  );
}

export function Cotizar({ envioId }: { envioId: string }) {
  const [monto, setMonto] = useState('');
  const [nota, setNota] = useState('');
  const { error, pendiente, correr } = useAccion();
  return (
    <form onSubmit={(e) => { e.preventDefault(); correr(() => cotizarEnvio(envioId, parseGs(monto), nota)); }} className="mt-2 flex flex-wrap gap-2">
      <input className="campo h-10 w-36" inputMode="numeric" value={monto} onChange={(e) => setMonto(e.target.value)} placeholder="Tarifa Gs" required />
      <input className="campo h-10 min-w-0 flex-1" value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Nota (opcional)" />
      <button className="btn-primario h-10 px-4" disabled={pendiente}>{pendiente && <Loader2 className="h-4 w-4 animate-spin" />} Guardar</button>
      {error && <p className="w-full text-error">{error}</p>}
    </form>
  );
}

export function Reembolso({ envioId }: { envioId: string }) {
  const [ref, setRef] = useState('');
  const { error, pendiente, correr } = useAccion();
  return (
    <form onSubmit={(e) => { e.preventDefault(); correr(() => marcarReembolso(envioId, ref)); }} className="mt-2 flex flex-wrap gap-2">
      <input className="campo h-10 min-w-0 flex-1" value={ref} onChange={(e) => setRef(e.target.value)} placeholder="Referencia de la transferencia" required />
      <button className="btn-primario h-10 px-4" disabled={pendiente}>{pendiente && <Loader2 className="h-4 w-4 animate-spin" />} Marcar reembolsado</button>
      {error && <p className="w-full text-error">{error}</p>}
    </form>
  );
}
