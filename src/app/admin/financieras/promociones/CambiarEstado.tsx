'use client';

import { useState, useTransition } from 'react';
import { estadoPromo } from '../actions';

const SIGUIENTES: Record<string, [string, string][]> = {
  borrador: [['aprobada', 'Aprobar'], ['finalizada', 'Descartar']],
  aprobada: [['publicada', 'Publicar'], ['borrador', 'Volver a borrador']],
  publicada: [['pausada', 'Pausar'], ['finalizada', 'Finalizar']],
  pausada: [['publicada', 'Reanudar'], ['finalizada', 'Finalizar']],
  finalizada: [['borrador', 'Reabrir como borrador']],
};

export function CambiarEstado({ id, estado, puedePublicar }: { id: string; estado: string; puedePublicar: boolean }) {
  const [error, setError] = useState('');
  const [pendiente, iniciar] = useTransition();
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap gap-1.5">
        {(SIGUIENTES[estado] ?? []).map(([e, t]) => {
          const bloqueada = e === 'publicada' && !puedePublicar;
          return (
            <button
              key={e}
              type="button"
              disabled={pendiente || bloqueada}
              title={bloqueada ? 'Falta autorización comercial o compatibilidad técnica, está vencida o la entidad está suspendida' : ''}
              className={`chip ${e === 'publicada' && !bloqueada ? 'chip-activo' : ''} disabled:opacity-40`}
              onClick={() =>
                iniciar(async () => {
                  const f = new FormData();
                  f.set('id', id);
                  f.set('estado', e);
                  const r = await estadoPromo(f);
                  setError(r.error ?? '');
                })
              }
            >
              {t}
            </button>
          );
        })}
      </div>
      {error && <p className="text-[11px] font-bold text-error">{error}</p>}
    </div>
  );
}
