'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, Tag, Wand2 } from 'lucide-react';
import { Aviso } from '@/components/ui/Aviso';
import { gs } from '@/lib/format';
import { SUGERENCIA } from '@/lib/descuentos';
import { guardarDescuentoCantidad } from '../actions';

/** El vendedor elige el % de la 2ª, 3ª y 4ª prenda en adelante (0031). Lo pone él: la comisión se calcula sobre el precio con descuento. */
export function FormDescuento({ pct2: p2, pct3: p3, pct4: p4 = 0, comision }: { pct2: number; pct3: number; pct4?: number; comision: number }) {
  const [pct2, setPct2] = useState(String(p2 || ''));
  const [pct3, setPct3] = useState(String(p3 || ''));
  const [pct4, setPct4] = useState(String(p4 || ''));
  const [error, setError] = useState('');
  const [ok, setOk] = useState(false);
  const [pendiente, start] = useTransition();
  const router = useRouter();

  const a = Math.round(Number(pct2) || 0);
  const b = Math.round(Number(pct3) || 0);
  const c = Math.round(Number(pct4) || 0);
  // Ejemplo del PDF: 4 prendas de Gs. 50.000
  const precio = 50000;
  const lineas = [0, a, b, c].map((pct, k) => ({ pos: k + 1, pct, final: precio - Math.round((precio * pct) / 100) }));
  const bruto = precio * 4;
  const neto = lineas.reduce((s, l) => s + l.final, 0);
  const paraVos = Math.round(neto * (1 - comision / 100));
  const sinDesc = Math.round(bruto * (1 - comision / 100));

  const guardar = () =>
    start(async () => {
      setError('');
      setOk(false);
      const r = await guardarDescuentoCantidad(a, b, c);
      if (r.error) return setError(r.error);
      setOk(true);
      router.refresh();
    });

  const campo = (label: string, valor: string, set: (v: string) => void) => (
    <label>
      <span className="etiqueta-campo">{label}</span>
      <div className="relative">
        <input className="campo pr-8" inputMode="numeric" value={valor} onChange={(e) => set(e.target.value.replace(/\D/g, '').slice(0, 2))} placeholder="0" />
        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-carbon-500">%</span>
      </div>
    </label>
  );

  return (
    <section className="tarjeta space-y-4 p-5">
      <div>
        <h2 className="flex items-center gap-2 text-lg font-extrabold text-violeta">
          <Tag className="h-5 w-5" /> Comprá más, ahorrá más
        </h2>
        <p className="mt-1 text-sm text-carbon-500">
          Si un comprador lleva varias prendas tuyas en la misma compra, la más cara va a precio normal y las siguientes con el descuento que elijas. Además paga un
          solo envío. Se muestra en tus prendas y en el carrito. Dejá en 0 lo que no quieras descontar.
        </p>
      </div>
      <div className="grid grid-cols-3 gap-3">
        {campo('2ª prenda', pct2, setPct2)}
        {campo('3ª prenda', pct3, setPct3)}
        {campo('4ª y siguientes', pct4, setPct4)}
      </div>
      <button
        type="button"
        className="flex items-center gap-1.5 text-[13px] font-bold text-violeta underline"
        onClick={() => {
          setPct2(String(SUGERENCIA.pct_2));
          setPct3(String(SUGERENCIA.pct_3));
          setPct4(String(SUGERENCIA.pct_4));
        }}
      >
        <Wand2 className="h-4 w-4" /> Usar lo sugerido: {SUGERENCIA.pct_2}%, {SUGERENCIA.pct_3}% y {SUGERENCIA.pct_4}%
      </button>
      <p className="text-[12px] text-carbon-500">Máximo 20% por prenda.</p>
      {(a > 0 || b > 0 || c > 0) && (
        <div className="rounded-2xl bg-fondo p-3 text-[13px]">
          <p className="font-bold">Ejemplo: te compran 4 prendas de {gs(precio)}</p>
          <ul className="my-1 text-carbon-500">
            {lineas.map((l) => (
              <li key={l.pos}>
                {l.pos}ª prenda: {gs(l.final)}{l.pct ? ` (−${l.pct}%)` : ' (precio normal)'}
              </li>
            ))}
          </ul>
          <p className="text-carbon-500">
            El comprador paga {gs(neto)} en vez de {gs(bruto)} (ahorra {gs(bruto - neto)}). Para vos quedan {gs(paraVos)}; sin descuento serían {gs(sinDesc)}, pero
            es más fácil que te lleven varias. La comisión de Pasamanos ({comision}%) se calcula sobre el precio con descuento.
          </p>
        </div>
      )}
      {error && <Aviso tipo="error">{error}</Aviso>}
      {ok && <Aviso tipo="ok">Guardamos tu descuento.</Aviso>}
      <button className="btn-secundario w-full" onClick={guardar} disabled={pendiente}>
        {pendiente && <Loader2 className="h-5 w-5 animate-spin" />} Guardar descuento
      </button>
    </section>
  );
}
