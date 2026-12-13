'use client';

import { useMemo, useState } from 'react';
import { Calculator, TriangleAlert } from 'lucide-react';
import { gs } from '@/lib/format';
import { calcular, EJEMPLO_CALCULADORA, type DatosCalculadora } from '@/lib/calculadora';

const CUOTAS = [1, 3, 6, 9, 12, 18, 24];

const CAMPOS: { k: keyof DatosCalculadora; label: string; ayuda?: string; sufijo?: string }[] = [
  { k: 'cantidad', label: 'Cantidad de productos', sufijo: 'u.' },
  { k: 'precio', label: 'Precio de abastecimiento (por unidad)', sufijo: 'Gs' },
  { k: 'transporte', label: 'Costo del transporte (toda la compra)', sufijo: 'Gs' },
  { k: 'reventa', label: 'Precio al que pensás revender (por unidad)', sufijo: 'Gs' },
  { k: 'ventas_mes', label: 'Productos que estimás vender por mes', sufijo: 'u.' },
  { k: 'gastos_mes', label: 'Gastos comerciales por mes', ayuda: 'Publicidad, bolsas, tu envío al cliente…', sufijo: 'Gs' },
  { k: 'comision_pct', label: 'Comisión de venta', ayuda: 'Lo que te cobra la plataforma o el canal donde vendés', sufijo: '%' },
  { k: 'interes_pct', label: 'Costo de la financiación (total)', ayuda: '0 si son cuotas sin intereses', sufijo: '%' },
];

/** Calculadora del comerciante (spec §15): cuánto invertís, cuánto pagás por mes y cuánto podrías ganar. Solo simula. */
export function CalculadoraComerciante({ inicial }: { inicial?: Partial<DatosCalculadora> }) {
  const [d, setD] = useState<DatosCalculadora>({ ...EJEMPLO_CALCULADORA, ...inicial });
  const x = useMemo(() => calcular(d), [d]);
  const poner = (k: keyof DatosCalculadora, v: string) => {
    const n = Number(v.replace(/\./g, '').replace(',', '.'));
    setD((p) => ({ ...p, [k]: Number.isFinite(n) && n >= 0 ? n : 0 }));
  };
  const fmt = (n: number) => (n ? n.toLocaleString('es-PY') : '');

  return (
    <section className="tarjeta space-y-5 p-5">
      <div className="flex items-center gap-3">
        <span className="grid h-10 w-10 place-items-center rounded-xl bg-lavanda text-violeta"><Calculator className="h-5 w-5" /></span>
        <div>
          <h2 className="text-lg font-extrabold text-violeta">Calculadora del comerciante</h2>
          <p className="text-sm text-carbon-500">Cuánto invertís, cuánto pagás por mes y cuánto te podría quedar al revender.</p>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {CAMPOS.map((c) => (
          <label key={c.k} className="block">
            <span className="etiqueta-campo">{c.label}</span>
            <div className="relative">
              <input
                inputMode="decimal"
                className="campo pr-12"
                value={fmt(d[c.k])}
                placeholder="0"
                onChange={(e) => poner(c.k, e.target.value)}
              />
              {c.sufijo && <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[12px] font-bold text-carbon-500">{c.sufijo}</span>}
            </div>
            {c.ayuda && <span className="mt-1 block text-[12px] text-carbon-500">{c.ayuda}</span>}
          </label>
        ))}
        <div className="sm:col-span-2">
          <span className="etiqueta-campo">Cantidad de cuotas</span>
          <div className="flex flex-wrap gap-2">
            {CUOTAS.map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setD((p) => ({ ...p, cuotas: n }))}
                className={`rounded-full px-4 py-2 text-sm font-bold ${d.cuotas === n ? 'bg-violeta text-white' : 'bg-lavanda text-violeta'}`}
              >
                {n === 1 ? 'Contado' : `${n} cuotas`}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Dato titulo="Inversión total" valor={gs(x.inversion)} detalle="Mercadería + transporte" fuerte />
        <Dato titulo={d.cuotas > 1 ? 'Cuota mensual' : 'Pagás de una vez'} valor={gs(x.cuota)} detalle={d.cuotas > 1 ? `${d.cuotas} cuotas · total ${gs(x.financiado)}` : 'Al contado'} fuerte />
        <Dato titulo="Costo por unidad" valor={gs(x.costo_unitario)} detalle="Incluye el transporte" />
        <Dato titulo="Facturación posible" valor={gs(x.facturacion)} detalle={`Si vendés las ${d.cantidad} unidades`} />
        <Dato titulo="Margen estimado" valor={gs(x.margen)} detalle={`${x.margen_pct}% sobre lo invertido, antes de impuestos`} tono={x.margen < 0 ? 'mal' : 'bien'} fuerte />
        <Dato titulo="Para pagar una cuota" valor={x.unidades_por_cuota === null ? '—' : `${x.unidades_por_cuota} u. por mes`} detalle="Incluye los gastos del mes" />
        <Dato titulo="Punto de equilibrio" valor={x.equilibrio_unidades === null ? 'No se alcanza' : `${x.equilibrio_unidades} u.`} detalle="Vendidas para recuperar lo invertido" tono={x.equilibrio_unidades === null ? 'mal' : undefined} />
        <Dato titulo="Tiempo para vender todo" valor={x.meses_venta === null ? '—' : `${x.meses_venta} ${x.meses_venta === 1 ? 'mes' : 'meses'}`} detalle={`A ${d.ventas_mes} por mes`} />
        <Dato
          titulo="Te quedaría sin vender"
          valor={`${x.stock_fin_cuotas} u.`}
          detalle={x.stock_fin_cuotas ? `Al pagar la última cuota (${gs(x.valor_stock_fin_cuotas)} al costo)` : 'Al pagar la última cuota'}
        />
      </div>

      {x.avisos.map((a) => (
        <p key={a} className="flex gap-2 rounded-2xl bg-alerta-bg p-3 text-sm text-carbon">
          <TriangleAlert className="h-4 w-4 shrink-0 text-alerta" /> {a}
        </p>
      ))}

      <details className="rounded-2xl bg-lavanda/30 p-3 text-sm" open={x.flujo.length <= 12}>
        <summary className="cursor-pointer font-bold text-violeta">Flujo de caja mes a mes</summary>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[560px] text-right text-[13px]">
            <thead className="text-[12px] text-carbon-500">
              <tr>
                <th className="py-1 text-left">Mes</th><th>Vendés</th><th>Cobrás</th><th>Gastos</th><th>Cuota</th><th>Queda</th><th>Caja</th><th>Stock</th>
              </tr>
            </thead>
            <tbody>
              {x.flujo.map((f) => (
                <tr key={f.mes} className="border-t border-carbon/5">
                  <td className="py-1 text-left font-bold">{f.mes}</td>
                  <td>{f.vendidos}</td>
                  <td>{gs(f.cobrado)}</td>
                  <td>{f.gastos ? gs(f.gastos) : '—'}</td>
                  <td>{f.cuota ? gs(f.cuota) : '—'}</td>
                  <td className={f.neto < 0 ? 'text-error' : ''}>{gs(f.neto)}</td>
                  <td className={`font-bold ${f.caja < 0 ? 'text-error' : 'text-violeta'}`}>{gs(f.caja)}</td>
                  <td>{f.stock}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>

      <p className="text-[12px] text-carbon-500">
        Es una simulación con los números que cargaste: no es una promesa de ganancia ni una oferta de crédito. Las ventas reales pueden ser
        menos o más lentas, y no incluye impuestos. Las cuotas las da tu banco o cooperativa según sus condiciones.
      </p>
    </section>
  );
}

function Dato({ titulo, valor, detalle, fuerte, tono }: { titulo: string; valor: string; detalle?: string; fuerte?: boolean; tono?: 'bien' | 'mal' }) {
  return (
    <div className={`rounded-2xl p-3 ${fuerte ? 'bg-lavanda/60' : 'bg-lavanda/25'}`}>
      <p className="text-[12px] font-bold text-carbon-500">{titulo}</p>
      <p className={`text-lg font-extrabold ${tono === 'mal' ? 'text-error' : tono === 'bien' ? 'text-ok' : 'text-violeta'}`}>{valor}</p>
      {detalle && <p className="text-[12px] text-carbon-500">{detalle}</p>}
    </div>
  );
}
