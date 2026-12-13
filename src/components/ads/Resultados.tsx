import { fecha, gs } from '@/lib/format';
import { Kpi } from '@/components/ui/Kpi';

export type EstadisticasAds = {
  impresiones: number;
  clics: number;
  clics_invalidos: number;
  ctr: number;
  costo_por_clic_gs: number | null;
  costo_mil_gs: number | null;
  ventas: number;
  ventas_gs: number;
  dias: { dia: string; impresiones: number; clics: number; clics_invalidos: number }[];
  piezas: { pieza_id: string; prenda_id: string | null; titulo: string; impresiones: number; clics: number }[];
};

const n = (x: number) => Number(x || 0).toLocaleString('es-PY');

/** Resultados de una campaña de Pasamanos Ads: solo totales, nunca datos de personas. */
export function Resultados({ e, conProductos }: { e: EstadisticasAds; conProductos: boolean }) {
  const max = Math.max(1, ...e.dias.map((d) => d.impresiones));
  return (
    <section className="tarjeta space-y-4 p-5">
      <div>
        <h2 className="text-lg font-extrabold text-tinta">Resultados</h2>
        <p className="text-[12px] text-carbon-500">Totales de la campaña. Se actualizan solos; no mostramos datos de las personas.</p>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi titulo="Veces que se vio" valor={n(e.impresiones)} nota="Impresiones" />
        <Kpi titulo="Clics" valor={n(e.clics)} nota={`${String(e.ctr).replace('.', ',')}% de las veces que se vio`} />
        <Kpi titulo="Costo por clic" valor={e.costo_por_clic_gs ? gs(e.costo_por_clic_gs) : '—'} nota="Lo pagado ÷ clics válidos" />
        <Kpi titulo="Costo cada 1.000 vistas" valor={e.costo_mil_gs ? gs(e.costo_mil_gs) : '—'} nota="Referencia" />
      </div>
      {e.clics_invalidos > 0 && (
        <p className="rounded-2xl bg-lavanda/60 px-4 py-2.5 text-[13px] text-violeta">
          Filtramos {n(e.clics_invalidos)} {e.clics_invalidos === 1 ? 'clic inválido' : 'clics inválidos'} (repetidos, automáticos o tuyos): no cuentan en tus resultados.
        </p>
      )}
      {e.dias.length > 0 && (
        <div>
          <p className="mb-2 text-[12px] font-bold text-carbon-500">Por día</p>
          <div className="flex h-32 gap-1 overflow-x-auto">
            {e.dias.map((d) => (
              <div key={d.dia} className="flex h-full min-w-[18px] flex-1 flex-col items-center gap-1" title={`${fecha(d.dia)}: ${n(d.impresiones)} vistas · ${n(d.clics)} clics`}>
                <div className="relative w-full flex-1">
                  <div className="absolute inset-x-0 bottom-0 overflow-hidden rounded-t-md bg-lila" style={{ height: `${Math.max(2, (d.impresiones / max) * 100)}%` }}>
                    {d.clics > 0 && (
                      <div className="absolute inset-x-0 bottom-0 bg-violeta" style={{ height: `${Math.min(100, Math.max(6, (d.clics / Math.max(1, d.impresiones)) * 100 * 5))}%` }} />
                    )}
                  </div>
                </div>
                <span className="text-[10px] text-carbon-500">{d.dia.slice(8, 10)}</span>
              </div>
            ))}
          </div>
          <p className="mt-1 flex gap-4 text-[11px] text-carbon-500">
            <span className="flex items-center gap-1"><i className="inline-block h-2.5 w-2.5 rounded bg-lila" /> Vistas</span>
            <span className="flex items-center gap-1"><i className="inline-block h-2.5 w-2.5 rounded bg-violeta" /> Clics (escala ×5)</span>
          </p>
        </div>
      )}
      {conProductos && e.piezas.length > 1 && (
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-[12px] text-carbon-500">
              <th className="py-1 font-semibold">Producto</th>
              <th className="py-1 text-right font-semibold">Vistas</th>
              <th className="py-1 text-right font-semibold">Clics</th>
            </tr>
          </thead>
          <tbody>
            {e.piezas.map((p) => (
              <tr key={p.pieza_id} className="border-t border-carbon/5">
                <td className="max-w-0 truncate py-1.5 pr-2">{p.titulo}</td>
                <td className="py-1.5 text-right">{n(p.impresiones)}</td>
                <td className="py-1.5 text-right">{n(p.clics)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {conProductos && (
        <p className="text-[12px] text-carbon-500">
          Mientras corrió la campaña se vendieron {n(e.ventas)} de estos productos{e.ventas ? ` (${gs(e.ventas_gs)})` : ''}. Es una referencia: Pasamanos no garantiza ventas y no todas se deben al anuncio.
        </p>
      )}
    </section>
  );
}
