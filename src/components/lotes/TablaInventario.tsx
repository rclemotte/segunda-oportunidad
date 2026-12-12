import { gs } from '@/lib/format';
import type { LoteItem } from '@/lib/lotes';

/** Inventario de solo lectura, con disponibles / reservadas / vendidas. */
export function TablaInventario({ items, netoLote, total }: { items: LoteItem[]; netoLote: number; total?: number }) {
  if (!items.length) return null;
  return (
    <div className="tarjeta overflow-x-auto">
      <table className="w-full min-w-[760px] text-sm">
        <thead className="text-left text-[12px] text-carbon-500">
          <tr className="border-b border-carbon/10">
            <th className="p-3">SKU</th><th className="p-3">Marca</th><th className="p-3">Modelo</th><th className="p-3">Tipo</th>
            <th className="p-3">Talle</th><th className="p-3">Color</th><th className="p-3">Condición</th>
            <th className="p-3 text-right">Cant.</th><th className="p-3 text-right">Disp.</th><th className="p-3 text-right">Reserv.</th><th className="p-3 text-right">Vend.</th>
            <th className="p-3 text-right">Neto c/u</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-carbon/5">
          {items.map((i) => (
            <tr key={i.id}>
              <td className="p-3 text-carbon-500">{i.sku || '—'}</td><td className="p-3">{i.marca}</td><td className="p-3">{i.modelo}</td><td className="p-3">{i.tipo}</td>
              <td className="p-3">{i.talle}</td><td className="p-3">{i.color}</td><td className="p-3">{i.condicion}</td>
              <td className="p-3 text-right font-bold">{i.cantidad}</td>
              <td className="p-3 text-right">{i.cantidad - i.reservada - i.vendida}</td>
              <td className="p-3 text-right">{i.reservada}</td><td className="p-3 text-right">{i.vendida}</td>
              <td className="p-3 text-right">{gs(i.neto_unidad_gs ?? netoLote)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {total != null && total > items.length && <p className="p-3 text-[12px] text-carbon-500">Mostrando {items.length} de {total.toLocaleString('es-PY')} variantes.</p>}
    </div>
  );
}
