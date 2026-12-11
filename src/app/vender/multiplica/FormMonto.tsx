'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, Receipt, Wand2 } from 'lucide-react';
import { Aviso } from '@/components/ui/Aviso';
import { gs, parseGs } from '@/lib/format';
import { guardarMonto, type DatosMonto } from '../actions';

const SUGERIDO = [
  { desde: 150000, pct: 5 },
  { desde: 300000, pct: 10 },
  { desde: 500000, pct: 15 },
];

/** Descuento por monto mínimo de compra (spec §13): "5% OFF desde Gs. 150.000". Lo paga el vendedor. */
export function FormMonto({ inicial }: { inicial: DatosMonto }) {
  const vacios = [0, 1, 2].map((k) => inicial.tramos[k] ?? { desde: 0, pct: 0 });
  const [activo, setActivo] = useState(inicial.activo);
  const [acumula, setAcumula] = useState(inicial.acumula);
  const [tramos, setTramos] = useState(vacios.map((t) => ({ desde: t.desde ? String(t.desde) : '', pct: t.pct ? String(t.pct) : '' })));
  const [error, setError] = useState('');
  const [ok, setOk] = useState(false);
  const [pendiente, start] = useTransition();
  const router = useRouter();

  const numeros = tramos.map((t) => ({ desde: parseGs(t.desde), pct: Math.min(50, Math.round(Number(t.pct) || 0)) }));
  const validos = numeros.filter((t) => t.desde > 0 && t.pct > 0).sort((a, b) => a.desde - b.desde);

  const cambiar = (k: number, campo: 'desde' | 'pct', valor: string) =>
    setTramos((ts) => ts.map((t, i) => (i === k ? { ...t, [campo]: campo === 'pct' ? valor.replace(/\D/g, '').slice(0, 2) : valor } : t)));

  const guardar = () =>
    start(async () => {
      setError('');
      setOk(false);
      const r = await guardarMonto({ activo, acumula, tramos: numeros });
      if (r.error) return setError(r.error);
      setOk(true);
      router.refresh();
    });

  return (
    <section className="tarjeta space-y-5 p-5">
      <div className="flex items-start gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-violeta text-lima">
          <Receipt className="h-6 w-6" />
        </span>
        <div className="flex-1">
          <h2 className="text-lg font-extrabold text-violeta">Descuento por monto de compra</h2>
          <p className="text-sm text-carbon-500">
            Un % sobre toda la compra en tu tienda cuando el comprador llega a cierto monto. Se calcula con los precios vigentes de tus prendas, sin el
            envío. Lo pagás vos y la comisión se calcula sobre el precio con descuento.
          </p>
        </div>
      </div>

      <label className="flex items-center justify-between gap-3 rounded-2xl bg-fondo px-4 py-3">
        <span className="text-sm font-bold text-carbon">{activo ? 'Promoción activa' : 'Promoción apagada'}</span>
        <input type="checkbox" className="h-5 w-5 accent-violeta" checked={activo} onChange={(e) => setActivo(e.target.checked)} />
      </label>

      <button
        type="button"
        className="flex items-center gap-1.5 rounded-2xl border-2 border-carbon/10 px-3 py-2 text-[13px] font-bold text-violeta"
        onClick={() => setTramos(SUGERIDO.map((t) => ({ desde: String(t.desde), pct: String(t.pct) })))}
      >
        <Wand2 className="h-3.5 w-3.5" /> Usar la sugerida: 5% desde 150.000 · 10% desde 300.000 · 15% desde 500.000
      </button>

      <div className="space-y-3">
        {tramos.map((t, k) => (
          <div key={k} className="grid grid-cols-[1fr_90px] gap-3">
            <label>
              <span className="etiqueta-campo">{k === 0 ? 'Desde' : `Desde (tramo ${k + 1}, opcional)`}</span>
              <div className="relative">
                <span className="absolute left-4 top-1/2 -translate-y-1/2 text-[15px] font-bold text-carbon-500">Gs.</span>
                <input
                  className="campo pl-12"
                  inputMode="numeric"
                  value={parseGs(t.desde) ? parseGs(t.desde).toLocaleString('es-PY').replace(/,/g, '.') : ''}
                  onChange={(e) => cambiar(k, 'desde', e.target.value)}
                  placeholder="0"
                />
              </div>
            </label>
            <label>
              <span className="etiqueta-campo">Descuento</span>
              <div className="relative">
                <input className="campo pr-8" inputMode="numeric" value={t.pct} onChange={(e) => cambiar(k, 'pct', e.target.value)} placeholder="0" />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-carbon-500">%</span>
              </div>
            </label>
          </div>
        ))}
      </div>
      <p className="-mt-3 text-[12px] text-carbon-500">Máximo 50%. Vale el tramo más alto al que llega la compra.</p>

      <label className="flex items-center justify-between gap-3">
        <span>
          <span className="block text-sm font-bold text-carbon">Sumar con tus otros descuentos</span>
          <span className="block text-[12px] text-carbon-500">
            {acumula
              ? 'Se suma al descuento de cada prenda y al de varias prendas (se calcula sobre el precio ya con esos descuentos).'
              : 'No se suma: las prendas con descuento propio no cuentan, y entre este y el de varias prendas se aplica el mayor.'}
          </span>
        </span>
        <input type="checkbox" className="h-5 w-5 accent-violeta" checked={acumula} onChange={(e) => setAcumula(e.target.checked)} />
      </label>

      {validos.length > 0 && (
        <div className="rounded-2xl bg-fondo p-3 text-[13px] text-carbon-500">
          <p className="font-bold text-carbon">Así lo ve el comprador</p>
          <p>{validos.map((t, k) => `${t.pct}%${k === 0 ? ' OFF' : ''} desde ${gs(t.desde)}`).join(' · ')}</p>
          <p className="mt-1">
            Ejemplo: una compra de {gs(validos[0].desde)} paga {gs(validos[0].desde - Math.round((validos[0].desde * validos[0].pct) / 100))}.
          </p>
        </div>
      )}

      {error && <Aviso tipo="error">{error}</Aviso>}
      {ok && <Aviso tipo="ok">Guardamos tu descuento por monto.</Aviso>}
      <button className="btn-primario w-full" onClick={guardar} disabled={pendiente}>
        {pendiente && <Loader2 className="h-5 w-5 animate-spin" />} Guardar descuento por monto
      </button>
    </section>
  );
}
