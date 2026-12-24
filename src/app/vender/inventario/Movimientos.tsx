import Link from 'next/link';
import { fechaHora } from '@/lib/format';
import { MOTIVOS_STOCK, type MovimientoStock } from '@/lib/inventario';

/** Con `titulos` (varios productos) cada movimiento dice de cuál es y lleva a su ficha */
export function Movimientos({ movimientos, titulos }: { movimientos: MovimientoStock[]; titulos?: Map<string, string> }) {
  if (!movimientos.length) return <p className="tarjeta p-4 text-[13px] text-carbon-500">Todavía no hay movimientos.</p>;
  return (
    <ul className="tarjeta divide-y divide-violeta-100 px-3.5">
      {movimientos.map((m) => {
        const motivo = MOTIVOS_STOCK[m.motivo] ?? m.motivo;
        const fila = (
          <>
            <span className="min-w-0">
              <b className="block truncate text-[14px] text-tinta">{titulos ? titulos.get(m.prenda_id) ?? 'Producto retirado' : motivo}</b>
              <span className="block text-[12px] text-carbon-500">{titulos && `${motivo} · `}{fechaHora(m.creado_en)}</span>
            </span>
            <span className="shrink-0 text-right">
              <b className={`block text-[15px] ${m.cantidad >= 0 ? 'text-ok' : 'text-error'}`}>{m.cantidad > 0 ? `+${m.cantidad}` : m.cantidad}</b>
              <span className="block text-[11.5px] text-carbon-500">quedan {m.stock_resultante}</span>
            </span>
          </>
        );
        const clase = 'flex items-center justify-between gap-3 py-2.5';
        return <li key={m.id}>{titulos?.has(m.prenda_id) ? <Link href={`/vender/inventario/${m.prenda_id}`} className={clase}>{fila}</Link> : <div className={clase}>{fila}</div>}</li>;
      })}
    </ul>
  );
}
