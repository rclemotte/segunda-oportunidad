'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Calculator, Loader2, Wand2 } from 'lucide-react';
import { Aviso } from '@/components/ui/Aviso';
import { gs, parseGs } from '@/lib/format';
import { CampoPct, Interruptor } from '@/components/multiplica/Controles';
import { guardarMonto, type DatosMonto } from '../../actions';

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
    <section className="tarjeta space-y-5 p-4 md:p-5">
      <p className="text-[13.5px] leading-snug text-carbon-500">
        Un % sobre toda la compra en tu tienda cuando el comprador llega a cierto monto. Se calcula con los precios vigentes de tus prendas, sin el
        envío. Lo pagás vos y la comisión se calcula sobre el precio con descuento.
      </p>

      <div className="rounded-2xl bg-violeta-50 px-4 py-2">
        <Interruptor titulo={activo ? 'Promoción activa' : 'Promoción apagada'} valor={activo} onCambio={setActivo} />
      </div>

      <button
        type="button"
        className="flex min-h-11 w-full items-center gap-2 rounded-2xl border-2 border-violeta-100 px-3 py-2 text-left text-[13px] font-bold leading-snug text-violeta"
        onClick={() => setTramos(SUGERIDO.map((t) => ({ desde: String(t.desde), pct: String(t.pct) })))}
      >
        <Wand2 className="h-4 w-4 shrink-0" aria-hidden /> Usar la sugerida: 5% desde 150.000 · 10% desde 300.000 · 15% desde 500.000
      </button>

      <div className="space-y-3">
        {tramos.map((t, k) => (
          <div key={k} className="grid grid-cols-[minmax(0,1fr)_96px] gap-2.5">
            <label className="block min-w-0">
              <span className="etiqueta-campo">{k === 0 ? 'Desde' : `Tramo ${k + 1} (opcional)`}</span>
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
            <CampoPct etiqueta="Descuento" valor={t.pct} onCambio={(x) => cambiar(k, 'pct', x)} />
          </div>
        ))}
      </div>
      <p className="-mt-3 text-[12px] text-carbon-500">Máximo 50%. Vale el tramo más alto al que llega la compra.</p>

      <Interruptor
        titulo="Sumar con tus otros descuentos"
        texto={
          acumula
            ? 'Se suma al descuento de cada prenda y al de varias prendas (se calcula sobre el precio ya con esos descuentos).'
            : 'No se suma: las prendas con descuento propio no cuentan, y entre este y el de varias prendas se aplica el mayor.'
        }
        valor={acumula}
        onCambio={setAcumula}
      />

      {validos.length > 0 && (
        <div className="rounded-2xl bg-violeta-50 p-3.5 text-[13px] text-carbon-500">
          <p className="flex items-center gap-1.5 font-bold text-tinta"><Calculator className="h-4 w-4 text-violeta" aria-hidden /> Simulador: así lo ve el comprador</p>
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
