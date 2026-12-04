'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Check, X } from 'lucide-react';
import { gs } from '@/lib/format';
import { responderOferta } from '@/app/ofertas/actions';

export function ResponderOferta({ id, monto }: { id: string; monto: number }) {
  const [rechazando, setRechazando] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState('');
  const [enviando, start] = useTransition();
  const router = useRouter();

  const responder = (aceptar: boolean) =>
    start(async () => {
      setError('');
      const r = await responderOferta(id, aceptar, motivo);
      if (r.error) return setError(r.error);
      router.refresh();
    });

  return (
    <div className="mt-3 space-y-2">
      {rechazando && (
        <input
          className="campo"
          maxLength={200}
          autoFocus
          placeholder="Motivo (opcional), ej.: lo mínimo es Gs. 150.000"
          value={motivo}
          onChange={(e) => setMotivo(e.target.value)}
        />
      )}
      {error && <p className="text-[13px] font-bold text-error">{error}</p>}
      <div className="grid grid-cols-2 gap-2">
        {rechazando ? (
          <>
            <button className="btn-secundario" disabled={enviando} onClick={() => setRechazando(false)}>
              Volver
            </button>
            <button className="btn-peligro" disabled={enviando} onClick={() => responder(false)}>
              <X className="h-4 w-4" /> Rechazar
            </button>
          </>
        ) : (
          <>
            <button className="btn-secundario" disabled={enviando} onClick={() => setRechazando(true)}>
              <X className="h-4 w-4" /> Rechazar
            </button>
            <button
              className="btn-primario"
              disabled={enviando}
              onClick={() => {
                if (confirm(`¿Aceptás vender esta prenda a ${gs(monto)}? La comisión se calcula sobre ese monto.`)) responder(true);
              }}
            >
              <Check className="h-4 w-4" /> Aceptar
            </button>
          </>
        )}
      </div>
    </div>
  );
}
