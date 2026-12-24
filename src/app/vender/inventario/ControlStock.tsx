'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, Minus, Plus } from 'lucide-react';
import { cambiarStock } from '../publicar/actions';

/** − [n] + para ajustar el stock sin abrir el producto */
export function ControlStock({ id, stock, bloqueado }: { id: string; stock: number; bloqueado?: boolean }) {
  const [valor, setValor] = useState(String(stock));
  const [pendiente, start] = useTransition();
  const router = useRouter();

  const guardar = (n: number) => {
    if (n < 0 || n === stock) return setValor(String(stock));
    setValor(String(n));
    start(async () => {
      const r = await cambiarStock(id, n);
      if (r.error) {
        alert(r.error);
        setValor(String(stock));
      }
      router.refresh();
    });
  };

  if (bloqueado) return <span className="text-sm font-bold text-carbon-500">{stock}</span>;

  const btn = 'grid h-10 w-10 place-items-center rounded-full bg-lavanda text-violeta disabled:opacity-40';
  return (
    <div className="flex items-center gap-1">
      <button type="button" className={btn} disabled={pendiente || stock <= 0} onClick={() => guardar(stock - 1)} aria-label="Restar una unidad">
        <Minus className="h-3.5 w-3.5" />
      </button>
      <input
        className="h-10 w-14 rounded-xl border border-violeta-200 bg-white text-center text-[16px] font-bold"
        inputMode="numeric"
        value={valor}
        onChange={(e) => setValor(e.target.value.replace(/\D/g, ''))}
        onBlur={() => guardar(parseInt(valor, 10) || 0)}
        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
        aria-label="Unidades en stock"
      />
      <button type="button" className={btn} disabled={pendiente} onClick={() => guardar(stock + 1)} aria-label="Sumar una unidad">
        {pendiente ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
      </button>
    </div>
  );
}
