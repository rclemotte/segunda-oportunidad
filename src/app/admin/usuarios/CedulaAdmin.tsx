'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { formatearCedula } from '@/lib/cedula';
import { guardarCedula } from '../actions';

/** Número de cédula de la persona (0097), editable por el admin. */
export function CedulaAdmin({ perfilId, inicial }: { perfilId: string; inicial: string | null }) {
  const [editando, setEditando] = useState(false);
  const [valor, setValor] = useState(inicial ?? '');
  const [guardada, setGuardada] = useState(inicial ?? '');
  const [pendiente, start] = useTransition();
  const router = useRouter();
  if (!editando) {
    return (
      <span className="text-[12px]">
        <span className="text-carbon-500">CI </span>
        {guardada ? <b>{formatearCedula(guardada)}</b> : <span className="font-bold text-alerta">sin cargar</span>}
        <button type="button" className="ml-2 font-bold text-violeta underline" onClick={() => setEditando(true)}>
          {guardada ? 'Corregir' : 'Cargar'}
        </button>
      </span>
    );
  }
  return (
    <span className="flex flex-wrap items-center gap-2">
      <input
        className="campo h-9 w-36 px-2 text-sm"
        value={valor}
        onChange={(e) => setValor(e.target.value)}
        inputMode="numeric"
        placeholder="Ej. 4567890"
        aria-label="Número de cédula"
        autoFocus
      />
      <button
        type="button"
        className="btn-primario h-9 px-3 text-[13px]"
        disabled={pendiente}
        onClick={() =>
          start(async () => {
            const r = await guardarCedula(perfilId, valor);
            if (r?.error) return alert(r.error);
            setGuardada(valor.replace(/\D/g, ''));
            setEditando(false);
            router.refresh();
          })
        }
      >
        {pendiente ? 'Guardando…' : 'Guardar'}
      </button>
      <button type="button" className="text-[12px] font-bold text-carbon-500 underline" onClick={() => { setValor(guardada); setEditando(false); }}>
        Cancelar
      </button>
    </span>
  );
}
