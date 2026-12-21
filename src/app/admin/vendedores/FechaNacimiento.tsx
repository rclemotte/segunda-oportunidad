'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { edad, limitesFecha } from '@/lib/edad';
import { guardarFechaNacimiento } from '../actions';

/** Fecha de nacimiento editable por el admin, para cargarla mirando la foto de la cédula (0090). */
export function FechaNacimiento({ perfilId, inicial }: { perfilId: string; inicial: string | null }) {
  const [valor, setValor] = useState(inicial ?? '');
  const [guardada, setGuardada] = useState(inicial ?? '');
  const [pendiente, start] = useTransition();
  const router = useRouter();
  const e = edad(guardada);
  return (
    <span className="flex flex-wrap items-center gap-2">
      <input
        type="date"
        className="campo h-9 w-40 px-2 text-sm"
        value={valor}
        min={limitesFecha().min}
        max={limitesFecha().max}
        onChange={(ev) => setValor(ev.target.value)}
        aria-label="Fecha de nacimiento"
      />
      {valor !== guardada && (
        <button
          type="button"
          className="btn-primario h-9 px-3 text-[13px]"
          disabled={pendiente}
          onClick={() =>
            start(async () => {
              const r = await guardarFechaNacimiento(perfilId, valor);
              if (r?.error) return alert(r.error);
              setGuardada(valor);
              router.refresh();
            })
          }
        >
          {pendiente ? 'Guardando…' : 'Guardar'}
        </button>
      )}
      {e !== null && valor === guardada && <span className="text-[12px] font-bold text-carbon-500">{e} años</span>}
      {!guardada && valor === guardada && <span className="text-[12px] font-bold text-alerta">sin cargar</span>}
    </span>
  );
}
