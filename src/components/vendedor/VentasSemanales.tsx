'use client';

import { useState } from 'react';
import { ArrowDownRight, ArrowUpRight } from 'lucide-react';
import { gs } from '@/lib/format';

export type Semana = { monto: number; ventas: number; desde: string; hasta: string };

/** Escala "linda" para el eje: 1, 2 o 5 × 10ⁿ por encima del máximo */
function tope(max: number) {
  const base = 10 ** Math.floor(Math.log10(Math.max(1, max)));
  return [1, 2, 5, 10].map((m) => m * base).find((t) => t >= max)!;
}
function corto(n: number) {
  if (n >= 1_000_000) return `${(n / 1_000_000).toLocaleString('es-PY', { maximumFractionDigits: 1 })} M`;
  return n >= 1000 ? `${(n / 1000).toLocaleString('es-PY', { maximumFractionDigits: 1 })} mil` : String(n);
}

/** Ventas (o entregas, en Logística) de las últimas 8 semanas. Tocar una barra muestra esa semana y cómo cambió contra la anterior. */
export function VentasSemanales({ semanas, medida = 'ventas' }: { semanas: Semana[]; medida?: 'ventas' | 'entregas' }) {
  const entregas = medida === 'entregas';
  const valor = (n: number) => (entregas ? `${n} ${n === 1 ? 'entrega' : 'entregas'}` : gs(n));
  const ultima = semanas.length - 1;
  const [elegida, setElegida] = useState(ultima);
  const total = semanas.reduce((s, x) => s + x.monto, 0);
  const escala = tope(entregas ? Math.max(2, ...semanas.map((s) => s.monto)) : Math.max(...semanas.map((s) => s.monto)));
  const sem = semanas[elegida];
  const previa = semanas[elegida - 1];
  const cambio = previa && previa.monto > 0 ? Math.round(((sem.monto - previa.monto) / previa.monto) * 100) : null;

  return (
    <div className="tarjeta p-4">
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
        <div className="min-w-0" aria-live="polite">
          <p className="text-[12px] font-semibold text-carbon-500">{elegida === ultima ? 'Últimos 7 días' : `Del ${sem.desde} al ${sem.hasta}`}</p>
          <p className="text-xl font-extrabold text-tinta">{valor(sem.monto)}</p>
          <p className="text-[12px] text-carbon-500">
            {!entregas && <span className="mr-1.5">{sem.ventas} {sem.ventas === 1 ? 'venta' : 'ventas'}</span>}
            {cambio !== null ? (
              <span className={`inline-flex items-center font-bold ${cambio >= 0 ? 'text-ok' : 'text-error'}`}>
                {cambio >= 0 ? <ArrowUpRight className="h-3.5 w-3.5" aria-hidden /> : <ArrowDownRight className="h-3.5 w-3.5" aria-hidden />}
                {cambio > 0 ? '+' : ''}
                {cambio}% vs. semana anterior
              </span>
            ) : (
              previa && <span>{entregas ? 'La' : '· la'} semana anterior no hubo {medida}</span>
            )}
          </p>
        </div>
        <p className="rounded-full bg-lila px-3 py-1.5 text-[12px] font-bold text-violeta-700">Total: {entregas ? total : gs(total)}</p>
      </div>

      <div className="mt-4 flex gap-2">
        <div className="flex h-32 shrink-0 flex-col justify-between text-right text-[10.5px] leading-none text-carbon-500" aria-hidden>
          <span>{corto(escala)}</span>
          <span>{corto(escala / 2)}</span>
          <span>0</span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="relative h-32">
            <div className="absolute inset-0 flex flex-col justify-between" aria-hidden>
              <span className="border-t border-violeta-100" />
              <span className="border-t border-violeta-100" />
              <span className="border-t border-violeta-200" />
            </div>
            <div className="relative flex h-full">
              {semanas.map((s, i) => (
                <button
                  key={s.desde}
                  type="button"
                  onClick={() => setElegida(i)}
                  onMouseEnter={() => setElegida(i)}
                  onMouseLeave={() => setElegida(ultima)}
                  aria-pressed={i === elegida}
                  aria-label={`Del ${s.desde} al ${s.hasta}: ${entregas ? valor(s.monto) : `${gs(s.monto)}, ${s.ventas} ventas`}`}
                  className="flex h-full min-w-0 flex-1 items-end justify-center"
                >
                  <span
                    className={`w-[62%] max-w-[30px] rounded-t transition-colors ${i === elegida ? 'bg-violeta' : 'bg-violeta-300'}`}
                    style={{ height: s.monto ? `max(4px, ${(s.monto / escala) * 100}%)` : 0 }}
                  />
                </button>
              ))}
            </div>
          </div>
          <div className="mt-1.5 flex text-center text-[10.5px] text-carbon-500" aria-hidden>
            {semanas.map((s, i) => (
              <span key={s.desde} className={`min-w-0 flex-1 ${i === elegida ? 'font-extrabold text-tinta' : ''}`}>{s.desde}</span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
