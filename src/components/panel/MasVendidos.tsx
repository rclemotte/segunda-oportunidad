import Link from 'next/link';
import { gs } from '@/lib/format';
import { urlFoto } from '@/lib/storage';
import type { VentaPanel } from '@/lib/panelVendedor';

/** Las tres prendas más vendidas de esas ventas */
export function MasVendidos({ ventas }: { ventas: Pick<VentaPanel, 'subtotal_gs' | 'pedido_items'>[] }) {
  const porPrenda = new Map<string, { id: string; titulo: string; foto: string | null; unidades: number; monto: number }>();
  for (const v of ventas) {
    // precio_gs es el precio antes de los descuentos: lo cobrado se reparte según el peso de cada prenda en la venta
    const publicado = v.pedido_items.reduce((s, x) => s + x.precio_gs, 0);
    for (const item of v.pedido_items) {
      const x = porPrenda.get(item.prenda_id) ?? { id: item.prenda_id, titulo: item.titulo, foto: item.foto, unidades: 0, monto: 0 };
      x.unidades += 1;
      x.monto += publicado ? Math.round((v.subtotal_gs * item.precio_gs) / publicado) : 0;
      porPrenda.set(item.prenda_id, x);
    }
  }
  const top = Array.from(porPrenda.values()).sort((a, b) => b.unidades - a.unidades || b.monto - a.monto).slice(0, 3);

  return (
    <div className="tarjeta p-4">
      <h3 className="mb-2 text-[14px] font-extrabold text-tinta">Productos más vendidos</h3>
      <ol className="space-y-2.5">
        {top.map((x, i) => (
          <li key={x.id}>
            <Link href={`/prenda/${x.id}`} className="flex items-center gap-2.5">
              <span className="w-3 text-center text-[13px] font-extrabold text-carbon-500">{i + 1}</span>
              <img src={urlFoto(x.foto)} alt="" className="h-10 w-10 shrink-0 rounded-xl object-cover" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-bold text-tinta">{x.titulo}</span>
                <span className="block text-[11.5px] text-carbon-500">{x.unidades} {x.unidades === 1 ? 'vendida' : 'vendidas'} · {gs(x.monto)}</span>
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </div>
  );
}
