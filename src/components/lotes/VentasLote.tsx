import { fechaHora, gs } from '@/lib/format';
import { ESTADOS_PEDIDO_LOTE, MODALIDADES_COMPRA, textoRegla, type Paquete, type PedidoLote, type Regla } from '@/lib/lotes';
import { Etiqueta } from '@/components/ui/Etiqueta';

export type VentaLote = {
  numero: number;
  modalidad: string;
  unidades: number;
  neto_gs: number;
  preparacion_gs: number;
  estado: PedidoLote['estado'];
  creado_en: string;
  pagado_en: string | null;
  confirmado?: boolean;
  ciudad: string | null;
  lineas: { cantidad: number; descripcion: string }[];
};

/** Surtidos, reglas y ventas de un lote, de solo lectura (proveedor y admin). */
export function VentasLote({ paquetes, reglas, ventas }: { paquetes: Paquete[]; reglas: Regla[]; ventas: VentaLote[] }) {
  return (
    <div className="space-y-4">
      {(paquetes.length > 0 || reglas.length > 0) && (
        <section className="tarjeta grid gap-4 p-5 text-sm md:grid-cols-2">
          {paquetes.length > 0 && (
            <div className="space-y-2">
              <h3 className="font-extrabold text-violeta">Surtidos predefinidos</h3>
              {paquetes.map((p) => (
                <p key={p.id}>
                  <b>{p.nombre}</b> · {p.unidades} prendas · {p.cantidad - p.reservados - p.vendidos} de {p.cantidad} disponibles
                  {p.garantizado && <span className="block text-carbon-500">{p.garantizado}</span>}
                </p>
              ))}
            </div>
          )}
          {reglas.length > 0 && (
            <div className="space-y-1">
              <h3 className="font-extrabold text-violeta">Reglas de composición</h3>
              <ul className="list-inside list-disc text-carbon-600">{reglas.map((r) => <li key={r.id}>{textoRegla(r)}</li>)}</ul>
            </div>
          )}
        </section>
      )}
      <section className="tarjeta space-y-3 p-5 text-sm">
        <h3 className="text-lg font-extrabold text-violeta">Ventas del lote</h3>
        {!ventas.length && <p className="text-carbon-500">Todavía no hay compras.</p>}
        {ventas.map((v) => {
          const listo = v.estado === 'pagado' && v.confirmado !== false;
          const est = v.estado === 'pagado' && !listo ? { nombre: 'Pagado · esperando objetivo', tono: 'violeta' as const } : ESTADOS_PEDIDO_LOTE[v.estado];
          return (
          <div key={v.numero} className="rounded-2xl bg-fondo p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-bold">Pedido #{v.numero} · {MODALIDADES_COMPRA[v.modalidad]?.nombre ?? v.modalidad} · {v.unidades} unidades{v.ciudad ? ` · ${v.ciudad}` : ''}</p>
              <Etiqueta tono={est.tono}>{est.nombre}</Etiqueta>
            </div>
            <p className="text-carbon-500">
              Recibís {gs(v.neto_gs + v.preparacion_gs)} · {v.pagado_en ? `pagado el ${fechaHora(v.pagado_en)}` : `reservado el ${fechaHora(v.creado_en)}`}
            </p>
            <details className="mt-1">
              <summary className="cursor-pointer text-[12px] font-bold text-violeta">{listo ? 'Qué preparar' : 'Qué incluye (todavía no lo prepares)'}</summary>
              <ul className="mt-1 text-[13px]">{v.lineas.map((l, i) => <li key={i}>{l.cantidad} × {l.descripcion}</li>)}</ul>
            </details>
          </div>
          );
        })}
      </section>
    </div>
  );
}
