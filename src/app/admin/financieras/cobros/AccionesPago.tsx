'use client';

import { useState, useTransition } from 'react';
import { ACCIONES_ADMIN } from '@/lib/pagos/estados';
import { transicionPago } from '../actions';

export function AccionesPago({ id, estado }: { id: string; estado: string }) {
  const [error, setError] = useState('');
  const [pendiente, iniciar] = useTransition();
  const acciones = ACCIONES_ADMIN[estado] ?? [];
  if (!acciones.length) return <p className="text-sm text-carbon-500">Este estado es final: no hay más cambios manuales.</p>;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {acciones.map((a) => (
          <button
            key={a.estado + a.texto}
            type="button"
            disabled={pendiente}
            className={`chip ${['acreditado', 'conciliado', 'desbloquear'].includes(a.estado) ? 'chip-activo' : ''} disabled:opacity-40`}
            onClick={() => {
              const f = new FormData();
              f.set('id', id);
              f.set('estado', a.estado);
              if (a.pide === 'monto') {
                const m = prompt('¿Cuánto se devolvió? (Gs)');
                if (!m) return;
                f.set('monto', m);
                f.set('nota', prompt('Motivo (opcional)') ?? '');
              } else if (a.pide === 'motivo') {
                const n = prompt('Motivo o referencia');
                if (n === null) return;
                f.set('nota', n);
              } else if (!confirm(`¿Marcar el cobro como "${a.texto}"?`)) return;
              iniciar(async () => {
                const r = await transicionPago(f);
                setError(r.error ?? '');
              });
            }}
          >
            {a.texto}
          </button>
        ))}
      </div>
      {error && <p className="text-sm text-error">{error}</p>}
    </div>
  );
}
