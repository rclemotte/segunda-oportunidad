'use client';

import { useState, useTransition } from 'react';
import { IdCard } from 'lucide-react';
import { verCedula } from '../actions';

type Cedula = { nombre: string; numero: string; frente: string | null; dorso: string | null };

/**
 * Botón "Ver cédula" en Admin → Usuarios: pide las fotos recién al tocarlo (no carga las de todos).
 * Devuelve dos celdas de la grilla de la fila: el botón (debajo del nombre) y el panel con las fotos (a todo el ancho).
 */
export function VerCedula({ perfilId }: { perfilId: string }) {
  const [cedula, setCedula] = useState<Cedula | null>(null);
  const [abierta, setAbierta] = useState(false);
  const [error, setError] = useState('');
  const [pendiente, start] = useTransition();
  return (
    <>
      <div className="md:col-start-1 md:row-start-2">
        <button
          type="button"
          className="inline-flex items-center gap-1.5 text-[13px] font-bold text-violeta underline"
          disabled={pendiente}
          onClick={() => {
            if (abierta) return setAbierta(false);
            if (cedula) return setAbierta(true);
            start(async () => {
              const r = await verCedula(perfilId);
              if ('error' in r && r.error) return setError(r.error);
              setCedula(r as Cedula);
              setAbierta(true);
            });
          }}
        >
          <IdCard className="h-4 w-4" />
          {pendiente ? 'Abriendo…' : abierta ? 'Ocultar cédula' : 'Ver cédula'}
        </button>
        {error && <span className="ml-2 text-[12px] text-error">{error}</span>}
      </div>
      {abierta && cedula && (
        <div className="rounded-2xl bg-lila/40 p-3 md:col-span-3">
          <p className="text-[13px]">
            <span className="text-carbon-500">Nombre en la cédula:</span> <b>{cedula.nombre}</b>
            <span className="ml-3 text-carbon-500">N.º</span> <b>{cedula.numero}</b>
          </p>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {[cedula.frente, cedula.dorso].map((u, k) =>
              u ? (
                <a key={k} href={u} target="_blank" rel="noreferrer" className="overflow-hidden rounded-xl border border-carbon/10 bg-white" title="Abrir en grande">
                  <img src={u} alt={k === 0 ? 'Cédula frente' : 'Cédula dorso'} className="max-h-80 w-full object-contain" />
                </a>
              ) : (
                <p key={k} className="text-sm text-error">Sin foto del {k === 0 ? 'frente' : 'dorso'}</p>
              ),
            )}
          </div>
          <p className="mt-2 text-[11px] text-carbon-500">Tocá una foto para verla en grande. El enlace vale 10 minutos y queda registrado en auditoría.</p>
        </div>
      )}
    </>
  );
}
