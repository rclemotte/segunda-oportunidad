'use client';

import { useState } from 'react';
import { gs } from '@/lib/format';

const dia = (f: string, conSemana = true) => new Date(`${f}T12:00:00Z`).toLocaleDateString('es-PY', { ...(conSemana && { weekday: 'short' }), day: 'numeric', month: 'short', timeZone: 'UTC' });

/** Barras por día (por semana si son 90 días). Al tocar una, arriba se lee su monto. */
export function VentasPorDia({ serie }: { serie: { dia: string; total: number }[] }) {
  const paso = serie.length > 45 ? 7 : 1;
  const barras: { titulo: string; total: number }[] = [];
  // Las semanas se cuentan desde hoy hacia atrás, así la última está completa
  for (let fin = serie.length; fin > 0; fin -= paso) {
    const tramo = serie.slice(Math.max(0, fin - paso), fin);
    barras.unshift({ titulo: paso > 1 ? `${dia(tramo[0].dia, false)} al ${dia(tramo[tramo.length - 1].dia, false)}` : dia(tramo[0].dia), total: tramo.reduce((s, d) => s + d.total, 0) });
  }
  const mayor = barras.reduce((m, b, i) => (b.total > barras[m].total ? i : m), 0);
  const [elegida, setElegida] = useState<number | null>(null);
  const i = elegida !== null && elegida < barras.length ? elegida : mayor;
  const tope = Math.max(1, barras[mayor].total);
  return (
    <div className="tarjeta p-4">
      <p className="text-[13px] text-carbon-500" aria-live="polite">
        {elegida === null && <>{paso > 1 ? 'Mejor semana' : 'Mejor día'}: </>}{barras[i].titulo} <b className="ml-1 whitespace-nowrap text-[15px] text-tinta">{gs(barras[i].total)}</b>
      </p>
      <div className="mt-3 flex h-32 items-end border-b border-violeta-100" onMouseLeave={() => setElegida(null)}>
        {barras.map((b, k) => (
          <button key={b.titulo} type="button" aria-label={`${b.titulo}: ${gs(b.total)}`} aria-pressed={k === i} className="flex h-full min-w-0 flex-1 items-end px-px" onClick={() => setElegida(k)} onMouseEnter={() => setElegida(k)}>
            <span className={`mx-auto block w-full max-w-[24px] rounded-t ${k === i ? 'bg-violeta' : 'bg-violeta-300'}`} style={{ height: b.total ? `${Math.max(2, (b.total / tope) * 100)}%` : 0 }} />
          </button>
        ))}
      </div>
      <p className="mt-1.5 flex justify-between text-[11.5px] text-carbon-500"><span>{dia(serie[0].dia, false)}</span><span>Hoy</span></p>
    </div>
  );
}
