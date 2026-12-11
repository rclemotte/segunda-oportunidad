'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Layers, Loader2, Wand2 } from 'lucide-react';
import { Aviso } from '@/components/ui/Aviso';
import { gs, parseGs } from '@/lib/format';
import { PRESETS, TOPE_ESCALON } from '@/lib/descuentos';
import { guardarMultiplica, type DatosMultiplica } from '../actions';

/** Pasamanos Multiplica (spec §4): % de 2ª/3ª/4ª+, mínimo, fechas, activar y acumulación. Lo paga el vendedor. */
export function FormMultiplica({ inicial, comision }: { inicial: DatosMultiplica; comision: number }) {
  const [activo, setActivo] = useState(inicial.activo);
  const [pct2, setPct2] = useState(String(inicial.pct2 || ''));
  const [pct3, setPct3] = useState(String(inicial.pct3 || ''));
  const [pct4, setPct4] = useState(String(inicial.pct4 || ''));
  const [minimo, setMinimo] = useState(inicial.minimoGs ? String(inicial.minimoGs) : '');
  const [desde, setDesde] = useState(inicial.desde);
  const [hasta, setHasta] = useState(inicial.hasta);
  const [acumula, setAcumula] = useState(inicial.acumula);
  const [error, setError] = useState('');
  const [ok, setOk] = useState(false);
  const [pendiente, start] = useTransition();
  const router = useRouter();

  const n = (x: string) => Math.min(TOPE_ESCALON, Math.round(Number(x) || 0));
  const [a, b, c] = [n(pct2), n(pct3), n(pct4)];
  const minimoNum = parseGs(minimo);

  // Ejemplo de la spec: 5 prendas de 70.000 a 20.000
  const precios = [70000, 50000, 40000, 30000, 20000];
  const lineas = precios.map((precio, k) => {
    const pct = k === 0 ? 0 : k === 1 ? a : k === 2 ? b : c;
    return { pos: k + 1, precio, pct, final: precio - Math.round((precio * pct) / 100) };
  });
  const bruto = precios.reduce((s, x) => s + x, 0);
  const neto = lineas.reduce((s, l) => s + l.final, 0);
  const llega = bruto >= minimoNum;

  const guardar = () =>
    start(async () => {
      setError('');
      setOk(false);
      const r = await guardarMultiplica({ activo, pct2: a, pct3: b, pct4: c, minimoGs: minimoNum, desde, hasta, acumula });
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
    <section className="tarjeta space-y-5 p-5">
      <div className="flex items-start gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-violeta text-lima">
          <Layers className="h-6 w-6" />
        </span>
        <div className="flex-1">
          <h2 className="text-lg font-extrabold text-violeta">Comprá más, ahorrá más</h2>
          <p className="text-sm text-carbon-500">
            Si te compran varias prendas en la misma compra, se ordenan de la más cara a la más barata: la primera va a precio normal y las siguientes con
            tu descuento. Además el comprador paga un solo envío.
          </p>
        </div>
      </div>

      <label className="flex items-center justify-between gap-3 rounded-2xl bg-fondo px-4 py-3">
        <span className="text-sm font-bold text-carbon">{activo ? 'Promoción activa' : 'Promoción apagada'}</span>
        <input type="checkbox" className="h-5 w-5 accent-violeta" checked={activo} onChange={(e) => setActivo(e.target.checked)} />
      </label>

      <div>
        <p className="etiqueta-campo">Configuraciones listas</p>
        <div className="grid grid-cols-3 gap-2">
          {PRESETS.map((p) => (
            <button
              key={p.nombre}
              type="button"
              className={`rounded-2xl border-2 px-2 py-2 text-center ${a === p.pct_2 && b === p.pct_3 && c === p.pct_4 ? 'border-violeta bg-lavanda' : 'border-carbon/10'}`}
              onClick={() => {
                setPct2(String(p.pct_2));
                setPct3(String(p.pct_3));
                setPct4(String(p.pct_4));
              }}
            >
              <span className="flex items-center justify-center gap-1 text-[13px] font-bold text-violeta">
                <Wand2 className="h-3.5 w-3.5" /> {p.nombre}
              </span>
              <span className="block text-[11px] text-carbon-500">
                {p.pct_2}% · {p.pct_3}% · {p.pct_4}%
              </span>
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-3 gap-3">
        {campo('2ª prenda', pct2, setPct2)}
        {campo('3ª prenda', pct3, setPct3)}
        {campo('4ª y siguientes', pct4, setPct4)}
      </div>
      <p className="-mt-3 text-[12px] text-carbon-500">Máximo {TOPE_ESCALON}% por prenda. Dejá en 0 lo que no quieras descontar.</p>

      <label className="block">
        <span className="etiqueta-campo">Monto mínimo de compra (opcional)</span>
        <div className="relative">
          <span className="absolute left-4 top-1/2 -translate-y-1/2 text-[15px] font-bold text-carbon-500">Gs.</span>
          <input
            className="campo pl-12"
            inputMode="numeric"
            value={minimoNum ? minimoNum.toLocaleString('es-PY').replace(/,/g, '.') : ''}
            onChange={(e) => setMinimo(e.target.value)}
            placeholder="0 = sin mínimo"
          />
        </div>
        <span className="mt-1 block text-[12px] text-carbon-500">Los descuentos se activan cuando las prendas participantes suman este monto (sin contar el envío).</span>
      </label>

      <div className="grid grid-cols-2 gap-3">
        <label>
          <span className="etiqueta-campo">Desde (opcional)</span>
          <input type="date" className="campo" value={desde} onChange={(e) => setDesde(e.target.value)} />
        </label>
        <label>
          <span className="etiqueta-campo">Hasta (opcional)</span>
          <input type="date" className="campo" value={hasta} onChange={(e) => setHasta(e.target.value)} />
        </label>
      </div>

      <label className="flex items-center justify-between gap-3">
        <span>
          <span className="block text-sm font-bold text-carbon">Sumar con los descuentos de cada prenda</span>
          <span className="block text-[12px] text-carbon-500">
            {acumula ? 'Una prenda que ya tiene su propio descuento también entra en esta promoción.' : 'Las prendas con descuento propio no entran en esta promoción.'}
          </span>
        </span>
        <input type="checkbox" className="h-5 w-5 accent-violeta" checked={acumula} onChange={(e) => setAcumula(e.target.checked)} />
      </label>

      {(a > 0 || b > 0 || c > 0) && (
        <div className="rounded-2xl bg-fondo p-3 text-[13px]">
          <p className="font-bold">Ejemplo: te compran 5 prendas</p>
          <ul className="my-1 text-carbon-500">
            {lineas.map((l) => (
              <li key={l.pos} className="flex justify-between">
                <span>
                  {l.pos}ª · {gs(l.precio)}
                  {llega && l.pct ? ` −${l.pct}%` : l.pos === 1 ? ' (precio normal)' : ''}
                </span>
                <span>{gs(llega ? l.final : l.precio)}</span>
              </li>
            ))}
          </ul>
          {llega ? (
            <p className="text-carbon-500">
              El comprador paga {gs(neto)} en vez de {gs(bruto)} (ahorra {gs(bruto - neto)}). Para vos quedan {gs(Math.round(neto * (1 - comision / 100)))}: la
              comisión de Pasamanos ({comision}%) se calcula sobre el precio con tu descuento.
            </p>
          ) : (
            <p className="text-carbon-500">Con tu mínimo de {gs(minimoNum)} este ejemplo ({gs(bruto)}) todavía no tendría descuento.</p>
          )}
        </div>
      )}

      {error && <Aviso tipo="error">{error}</Aviso>}
      {ok && <Aviso tipo="ok">Guardamos tu promoción.</Aviso>}
      <button className="btn-primario w-full" onClick={guardar} disabled={pendiente}>
        {pendiente && <Loader2 className="h-5 w-5 animate-spin" />} Guardar promoción
      </button>
    </section>
  );
}
