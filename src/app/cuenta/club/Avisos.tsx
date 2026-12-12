'use client';

import { useState, useTransition } from 'react';
import { Bell } from 'lucide-react';
import { Aviso } from '@/components/ui/Aviso';
import { guardarAvisos } from './actions';

export type PrefAvisos = { email: boolean; puntos: boolean; promos: boolean; cupones: boolean };

/** Qué avisos del Club recibe (0047). Los de tus compras llegan siempre. */
export function Avisos({ inicial }: { inicial: PrefAvisos }) {
  const [p, setP] = useState(inicial);
  const [error, setError] = useState('');
  const [pendiente, start] = useTransition();
  const cambiar = (k: keyof PrefAvisos, v: boolean) => {
    const nuevo = { ...p, [k]: v };
    setP(nuevo);
    start(async () => {
      const r = await guardarAvisos(nuevo);
      setError(r.error ?? '');
      if (r.error) setP(p);
    });
  };
  const fila = (k: keyof PrefAvisos, t: string, d: string) => (
    <label className="flex items-center justify-between gap-3 py-2.5">
      <span>
        <span className="block text-sm font-bold text-carbon">{t}</span>
        <span className="block text-[12px] text-carbon-500">{d}</span>
      </span>
      <input type="checkbox" className="h-5 w-5 accent-violeta" checked={p[k]} disabled={pendiente} onChange={(e) => cambiar(k, e.target.checked)} />
    </label>
  );
  return (
    <section className="tarjeta p-5">
      <h2 className="mb-1 flex items-center gap-2 font-extrabold text-violeta">
        <Bell className="h-4 w-4" /> Tus avisos del Club
      </h2>
      <div className="divide-y divide-carbon/5">
        {fila('puntos', 'Puntos', 'Cuando ganás puntos, cuando se liberan y antes de que venzan.')}
        {fila('cupones', 'Cupones', 'Cuando una tienda te regala un cupón.')}
        {fila('promos', 'Promos de tiendas donde compraste', 'Como mucho uno cada 3 días.')}
        {fila('email', 'También por email', 'Si lo apagás, te llegan solo en la campanita de la app.')}
      </div>
      <p className="mt-1 text-[11px] text-carbon-500">Los avisos de tus compras y entregas llegan siempre. WhatsApp lo elegís arriba.</p>
      {error && <Aviso tipo="error">{error}</Aviso>}
    </section>
  );
}
