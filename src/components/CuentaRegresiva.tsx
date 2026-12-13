'use client';

import { useEffect, useState } from 'react';
import { Timer } from 'lucide-react';

/** "Termina en 02:14:33" para una oferta flash (0036) */
export function CuentaRegresiva({ hasta, texto = 'Oferta flash: termina en' }: { hasta: string; texto?: string }) {
  const [resta, setResta] = useState<number | null>(null);
  useEffect(() => {
    const fin = new Date(hasta).getTime();
    const tic = () => setResta(Math.max(0, fin - Date.now()));
    tic();
    const t = setInterval(tic, 1000);
    return () => clearInterval(t);
  }, [hasta]);
  if (resta === null) return null;
  const h = Math.floor(resta / 3600000);
  const m = Math.floor((resta % 3600000) / 60000);
  const s = Math.floor((resta % 60000) / 1000);
  const dos = (x: number) => String(x).padStart(2, '0');
  return (
    <p className="flex items-center gap-2 rounded-2xl bg-degrade-violeta px-4 py-2.5 text-sm font-bold text-lila">
      <Timer className="h-4 w-4" />
      {resta > 0 ? (
        <>
          {texto} <span className="tabular-nums">{h > 23 ? `${Math.floor(h / 24)}d ${dos(h % 24)}` : dos(h)}:{dos(m)}:{dos(s)}</span>
        </>
      ) : (
        'La oferta flash terminó'
      )}
    </p>
  );
}
