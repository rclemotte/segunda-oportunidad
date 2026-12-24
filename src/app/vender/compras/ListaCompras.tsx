import Link from 'next/link';
import { ChevronRight, Truck } from 'lucide-react';
import { debeCompra, resumenItems, unidades, type Compra } from '@/lib/compras';
import { gs } from '@/lib/format';
import { cuandoVence, diaMes, hoyPy } from '@/lib/ventaLocal';
import { Etiqueta } from '@/components/ui/Etiqueta';

export function ListaCompras({ compras }: { compras: Compra[] }) {
  const hoy = Date.parse(hoyPy());
  return (
    <ul className="tarjeta divide-y divide-violeta-100 px-3.5">
      {compras.map((c) => {
        const debe = debeCompra(c);
        const dias = c.vence_el ? Math.round((Date.parse(c.vence_el) - hoy) / 86400000) : null;
        return (
          <li key={c.id}>
            <Link href={`/vender/compras/${c.id}`} className={`flex items-center gap-3 py-3 ${c.anulada_en ? 'opacity-50' : ''}`}>
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-lila text-violeta"><Truck className="h-5 w-5" aria-hidden /></span>
              <span className="min-w-0 flex-1">
                <span className="line-clamp-2 text-[14px] font-bold leading-tight text-tinta">{c.proveedores_tienda?.nombre ?? 'Sin proveedor'}</span>
                <span className="block truncate text-[12px] text-carbon-500">{resumenItems(c.compras_mercaderia_items)}</span>
                <span className="block text-[12px] text-carbon-500">{diaMes(c.fecha)} · {unidades(c.compras_mercaderia_items)} unid.</span>
              </span>
              <span className="flex shrink-0 flex-col items-end gap-0.5">
                <b className="text-[14px] text-tinta">{gs(c.total_gs)}</b>
                {c.anulada_en ? (
                  <Etiqueta tono="error">Anulada</Etiqueta>
                ) : debe ? (
                  <Etiqueta tono={dias !== null && dias < 0 ? 'error' : dias !== null && dias <= 3 ? 'alerta' : 'violeta'}>{debe === c.total_gs ? '' : 'Debés '}{debe === c.total_gs ? (dias === null ? 'Por pagar' : cuandoVence(dias)) : gs(debe)}</Etiqueta>
                ) : (
                  <Etiqueta tono="ok">Pagada</Etiqueta>
                )}
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-violeta" aria-hidden />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
