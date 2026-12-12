import { gs } from '@/lib/format';
import { NOMBRE_MODALIDAD, type Cotizacion } from '@/lib/lotes';

/** Precio comercial calculado por modalidad, con el desglose (solo admin). */
export function PreciosLote({ precios }: { precios: Record<string, Cotizacion> | null }) {
  const lista = Object.entries(precios ?? {});
  if (!lista.length) return null;
  return (
    <section className="tarjeta space-y-3 p-5 text-sm">
      <h3 className="text-lg font-extrabold text-violeta">Precio comercial calculado</h3>
      <p className="text-[13px] text-carbon-500">
        Ejemplos con la compra mínima (y el lote entero). Los costos fijos se reparten entre las unidades del pedido. Se cambia en Mayoristas → Precios.
      </p>
      <div className="grid gap-3 md:grid-cols-3">
        {lista.map(([k, c]) => (
          <div key={k} className="rounded-2xl bg-fondo p-4">
            <p className="text-[12px] font-bold text-carbon-500">{NOMBRE_MODALIDAD[k] ?? k} · {c.unidades.toLocaleString('es-PY')} u.</p>
            <p className="mt-1 text-xl font-extrabold text-violeta">{gs(c.total_gs)}</p>
            <p className="text-[12px] text-carbon-500">{gs(c.por_unidad_gs)} por unidad</p>
            <dl className="mt-3 space-y-1 text-[12px]">
              <div className="flex justify-between"><dt>Proveedor (neto)</dt><dd>{gs(c.neto_gs)}</dd></div>
              {c.preparacion_gs > 0 && <div className="flex justify-between"><dt>Preparación</dt><dd>{gs(c.preparacion_gs)}</dd></div>}
              <div className="flex justify-between font-bold text-ok"><dt>Contribución Pasamanos</dt><dd>{gs(c.contribucion_gs)}{c.contribucion_pct != null ? ` (${String(c.contribucion_pct).replace('.', ',')}%)` : ''}</dd></div>
              <div className="flex justify-between"><dt>IVA del servicio</dt><dd>{gs(c.iva_gs)}</dd></div>
              <div className="flex justify-between"><dt>Costos por pedido</dt><dd>{gs(c.costos_gs)}</dd></div>
              {c.procesamiento_gs > 0 && <div className="flex justify-between"><dt>Costo de cobro</dt><dd>{gs(c.procesamiento_gs)}</dd></div>}
              <div className="flex justify-between"><dt>Reserva de contingencias</dt><dd>{gs(c.reserva_gs)}</dd></div>
            </dl>
          </div>
        ))}
      </div>
    </section>
  );
}
