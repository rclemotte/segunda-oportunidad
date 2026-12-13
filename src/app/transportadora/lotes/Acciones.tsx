'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { marcarRetiroLote, estadoEnvioLote } from '../actions';

export function BotonRetiro({ retiroId, n }: { retiroId: string; n: number }) {
  const router = useRouter();
  const [p, start] = useTransition();
  return (
    <button className="btn-acento h-10 px-4 text-sm" disabled={p} onClick={() => {
      const nota = prompt(`¿Retiraste los ${n} pedidos listos de este depósito? Nota (opcional):`);
      if (nota === null) return;
      start(async () => {
        const r = await marcarRetiroLote(retiroId, nota);
        if (r.error) alert(r.error);
        router.refresh();
      });
    }}>
      {p && <Loader2 className="h-4 w-4 animate-spin" />} Marcar retirado
    </button>
  );
}

const SIGUIENTES: Record<string, { v: string; t: string }[]> = {
  domicilio: [{ v: 'en_transito', t: 'En tránsito' }, { v: 'en_reparto', t: 'En reparto' }, { v: 'entregado', t: 'Entregado' }, { v: 'entrega_fallida', t: 'Entrega fallida' }],
  sucursal: [{ v: 'en_transito', t: 'En tránsito' }, { v: 'disponible_retiro', t: 'En sucursal' }, { v: 'entregado', t: 'Entregado' }, { v: 'entrega_fallida', t: 'Entrega fallida' }],
  flete: [{ v: 'en_transito', t: 'En tránsito' }, { v: 'entregado', t: 'Entregado' }, { v: 'entrega_fallida', t: 'Entrega fallida' }],
};

export function EstadoEnvio({ envioId, modalidad, estado, guia }: { envioId: string; modalidad: string; estado: string; guia: string | null }) {
  const router = useRouter();
  const [p, start] = useTransition();
  const [g, setG] = useState(guia ?? '');
  const opciones = (SIGUIENTES[modalidad] ?? SIGUIENTES.domicilio).filter((o) => o.v !== estado);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <input className="campo h-9 w-36 text-[13px]" placeholder="N° de guía" value={g} onChange={(e) => setG(e.target.value)} />
      {opciones.map((o) => (
        <button key={o.v} disabled={p} className={`h-9 rounded-full px-3 text-[13px] font-bold ${o.v === 'entregado' ? 'bg-lila text-violeta' : o.v === 'entrega_fallida' ? 'border border-error text-error' : 'border border-violeta/30 text-violeta'}`}
          onClick={() => {
            const nota = o.v === 'entrega_fallida' ? prompt('¿Qué pasó?') : o.v === 'entregado' ? prompt('¿Quién recibió? (nombre o nota)') : '';
            if (nota === null) return;
            start(async () => {
              const r = await estadoEnvioLote(envioId, o.v, nota, g);
              if (r.error) alert(r.error);
              router.refresh();
            });
          }}>
          {o.t}
        </button>
      ))}
      {p && <Loader2 className="h-4 w-4 animate-spin text-violeta" />}
    </div>
  );
}
