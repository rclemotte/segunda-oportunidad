'use client';

import { useState, useTransition } from 'react';
import { estadoProducto } from '../actions';

const SIGUIENTES: Record<string, [string, string][]> = {
  borrador: [['publicado', 'Publicar']],
  publicado: [['pausado', 'Pausar']],
  pausado: [['publicado', 'Reanudar'], ['borrador', 'Volver a borrador']],
};

export function EstadoProducto({ id, estado, puedePublicar }: { id: string; estado: string; puedePublicar: boolean }) {
  const [error, setError] = useState('');
  const [pendiente, iniciar] = useTransition();
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      {(SIGUIENTES[estado] ?? []).map(([e, t]) => {
        const bloqueado = e === 'publicado' && !puedePublicar;
        return (
          <button
            key={e}
            type="button"
            disabled={pendiente || bloqueado}
            title={bloqueado ? 'Falta el enlace oficial, la autorización de la entidad, o la entidad está suspendida' : ''}
            className={`chip ${e === 'publicado' && !bloqueado ? 'chip-activo' : ''} disabled:opacity-40`}
            onClick={() =>
              iniciar(async () => {
                const f = new FormData();
                f.set('id', id);
                f.set('estado', e);
                const r = await estadoProducto(f);
                setError(r.error ?? '');
              })
            }
          >
            {t}
          </button>
        );
      })}
      {error && <span className="text-[12px] text-error">{error}</span>}
    </span>
  );
}
