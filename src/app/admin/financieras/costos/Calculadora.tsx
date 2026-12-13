'use client';

import { useState, useTransition } from 'react';
import { gs, parseGs } from '@/lib/format';
import { Aviso } from '@/components/ui/Aviso';
import { calcularRentabilidad } from '../actions';

type R = Record<string, number | boolean>;
const fmt = (n: number) => (n ? n.toLocaleString('es-PY').replace(/,/g, '.') : '');

/** Calculadora del motor de rentabilidad (spec §19): simula una venta y muestra la contribución de Pasamanos */
export function Calculadora({ comisionDefecto }: { comisionDefecto: number }) {
  const [d, setD] = useState({ venta: 3600000, comision: 16.67, envioCobrado: 120000, envioCosto: 100000, medio: 'credito', subsidio: 0, financiero: 0 });
  const [r, setR] = useState<R | null>(null);
  const [error, setError] = useState('');
  const [pend, iniciar] = useTransition();
  const calcular = () =>
    iniciar(async () => {
      const x = await calcularRentabilidad(d);
      if (!x || 'error' in x) return setError(x ? String(x.error) : 'No se pudo calcular');
      setError('');
      setR(x);
    });
  const num = (k: keyof typeof d, gsFmt = true) => (
    <input
      inputMode="numeric"
      className="campo"
      value={gsFmt ? fmt(d[k] as number) : String(d[k])}
      onChange={(e) => setD({ ...d, [k]: gsFmt ? parseGs(e.target.value) : Number(e.target.value.replace(',', '.')) || 0 })}
    />
  );
  const filas: [string, string, 'mas' | 'menos' | 'total'][] = [
    ['comision_gs', 'Comisión / margen de Pasamanos', 'mas'],
    ['iva_comision_gs', 'IVA incluido en la comisión', 'menos'],
    ['envio_diferencia_gs', 'Diferencia del envío', 'mas'],
    ['iva_envio_gs', 'IVA incluido en la diferencia del envío', 'menos'],
    ['cobro_gs', 'Costo de cobro', 'menos'],
    ['financiero_gs', 'Costo financiero (cuotas)', 'menos'],
    ['costos_variables_gs', 'Costos variables', 'menos'],
    ['reserva_gs', 'Reserva de contingencias', 'menos'],
    ['subsidio_gs', 'Aporte de Pasamanos a promociones', 'menos'],
    ['contribucion_final_gs', 'Contribución final de Pasamanos', 'total'],
  ];

  return (
    <section className="tarjeta space-y-4 p-5">
      <h2 className="text-lg font-extrabold text-violeta">Calculadora de rentabilidad</h2>
      <p className="text-sm text-carbon-500">
        Simulá una operación antes de aprobar una promoción o un convenio. Viene cargado el ejemplo mayorista de la spec (proveedor Gs. 3.000.000, precio Gs. 3.600.000). La comisión
        de las tiendas va de 10% a 20% según el plan ({comisionDefecto}% en Profesional).
      </p>
      <div className="grid gap-4 sm:grid-cols-4">
        <label className="block"><span className="etiqueta-campo">Venta (Gs.)</span>{num('venta')}</label>
        <label className="block"><span className="etiqueta-campo">Comisión o margen (%)</span>{num('comision', false)}</label>
        <label className="block"><span className="etiqueta-campo">Envío cobrado (Gs.)</span>{num('envioCobrado')}</label>
        <label className="block"><span className="etiqueta-campo">Costo real del envío (Gs.)</span>{num('envioCosto')}</label>
        <label className="block">
          <span className="etiqueta-campo">Medio de pago</span>
          <select className="campo" value={d.medio} onChange={(e) => setD({ ...d, medio: e.target.value })}>
            <option value="transferencia">Transferencia</option>
            <option value="credito">Tarjeta de crédito</option>
            <option value="debito">Tarjeta de débito</option>
            <option value="qr">QR</option>
          </select>
        </label>
        <label className="block"><span className="etiqueta-campo">Costo financiero de cuotas (%)</span>{num('financiero', false)}</label>
        <label className="block"><span className="etiqueta-campo">Aporte de Pasamanos (Gs.)</span>{num('subsidio')}</label>
        <button type="button" onClick={calcular} disabled={pend} className="btn-primario self-end">{pend ? 'Calculando…' : 'Calcular'}</button>
      </div>
      {error && <Aviso tipo="error">{error}</Aviso>}
      {r && (
        <div className="grid gap-4 md:grid-cols-[1fr_auto]">
          <dl className="divide-y divide-carbon/5 rounded-2xl bg-fondo px-4 text-sm">
            <div className="flex justify-between py-2 text-carbon-500"><dt>Total que paga el comprador</dt><dd>{gs(Number(r.total_cobrado_gs))}</dd></div>
            <div className="flex justify-between py-2 text-carbon-500"><dt>Para el vendedor o proveedor</dt><dd>{gs(Number(r.vendedor_gs))}</dd></div>
            <div className="flex justify-between py-2 text-carbon-500"><dt>Para la transportadora</dt><dd>{gs(Number(r.transportadora_gs))}</dd></div>
            {filas.map(([k, n, t]) =>
              Number(r[k]) || t === 'total' ? (
                <div key={k} className={`flex justify-between py-2 ${t === 'total' ? 'text-base font-extrabold text-violeta' : ''}`}>
                  <dt>{n}</dt>
                  <dd className={t === 'menos' ? 'text-error' : ''}>{t === 'menos' ? '−' : ''}{gs(Number(r[k]))}</dd>
                </div>
              ) : null,
            )}
          </dl>
          <div className={`rounded-2xl p-4 text-center ${r.aprobada ? 'bg-ok-bg text-ok' : 'bg-error-bg text-error'}`}>
            <p className="text-3xl font-extrabold">{Number(r.margen_pct).toLocaleString('es-PY')}%</p>
            <p className="text-[12px] font-bold">sobre lo cobrado</p>
            <p className="mt-2 text-[12px]">Mínimo {Number(r.margen_min_pct)}%: {r.aprobada ? 'la operación es rentable' : 'necesita aprobación o cambiar condiciones'}</p>
          </div>
        </div>
      )}
      <p className="text-[11px] text-carbon-500">El IVA es una estimación con la tasa cargada; la estructura de impuestos de la intermediación la tiene que validar el contador.</p>
    </section>
  );
}
