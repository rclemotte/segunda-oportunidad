import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Plus } from 'lucide-react';
import { requerirSesion } from '@/lib/sesion';
import { fechaHora, gs } from '@/lib/format';
import { Aviso } from '@/components/ui/Aviso';
import { Titulo } from '@/components/ui/Titulo';
import { nombreCanal, nombreMedio } from '@/lib/ventaLocal';
import { BotonAnular } from '../../BotonAnular';
import { BotonImprimir } from './BotonImprimir';
import { FormFactura } from './FormFactura';
import { planDelVendedor } from '@/lib/planes';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Venta' };

type Venta = {
  id: string;
  numero: number;
  subtotal_gs: number;
  descuento_gs: number;
  total_gs: number;
  medio_pago: string;
  canal: string;
  nota: string;
  anulada_en: string | null;
  creado_en: string;
  clientes: { id: string; nombre: string; telefono: string; ci_ruc: string } | null;
  sucursales: { nombre: string } | null;
  ventas_locales_items: { id: string; titulo: string; talle: string; cantidad: number; precio_unit_gs: number }[];
};

export default async function VentaLocal({ params, searchParams }: { params: { id: string }; searchParams: { nueva?: string } }) {
  const { supabase, user } = await requerirSesion('/vender/caja');
  const [{ data }, { data: v }] = await Promise.all([
    supabase
      .from('ventas_locales')
      .select('id, numero, subtotal_gs, descuento_gs, total_gs, medio_pago, canal, nota, anulada_en, creado_en, clientes(id, nombre, telefono, ci_ruc), sucursales(nombre), ventas_locales_items(id, titulo, talle, cantidad, precio_unit_gs)')
      .eq('id', params.id)
      .eq('vendedor_id', user.id)
      .maybeSingle(),
    supabase.from('vendedores').select('alias, ciudad, plan, plan_vence_en').eq('perfil_id', user.id).maybeSingle(),
  ]);
  if (!data) notFound();
  const venta = data as unknown as Venta;
  const [{ plan }, { data: factura }] = await Promise.all([
    planDelVendedor(supabase, v ?? null),
    supabase.from('facturas').select('id, numero_completo').eq('venta_id', venta.id).is('anulada_en', null).maybeSingle(),
  ]);

  return (
    <div className="contenedor max-w-lg pt-4 md:pt-8">
      <div className="print:hidden">
        <Titulo titulo={`Venta #${venta.numero}`} volver="/vender/caja/ventas" />
        {searchParams.nueva && (
          <div className="mb-4">
            <Aviso tipo="ok">Venta registrada. El stock ya se descontó.</Aviso>
          </div>
        )}
        {venta.anulada_en && (
          <div className="mb-4">
            <Aviso tipo="error">Venta anulada el {fechaHora(venta.anulada_en)}. El stock volvió al inventario.</Aviso>
          </div>
        )}
      </div>

      <section className="tarjeta p-5 text-sm print:shadow-none">
        <div className="text-center">
          <p className="text-lg font-extrabold text-violeta">{v?.alias}</p>
          <p className="text-[12px] text-carbon-500">{v?.ciudad} · Comprobante interno, no válido como factura</p>
          <p className="mt-1 text-[12px] text-carbon-500">
            #{venta.numero} · {fechaHora(venta.creado_en)}{venta.sucursales ? ` · ${venta.sucursales.nombre}` : ''}
          </p>
        </div>
        <ul className="my-4 divide-y divide-carbon/5 border-y border-carbon/10">
          {venta.ventas_locales_items.map((i) => (
            <li key={i.id} className="flex justify-between gap-3 py-2">
              <span className="min-w-0">
                <span className="block truncate font-bold">{i.titulo}</span>
                <span className="text-[12px] text-carbon-500">
                  {i.cantidad} × {gs(i.precio_unit_gs)} · talle {i.talle}
                </span>
              </span>
              <span className="shrink-0 font-bold">{gs(i.cantidad * i.precio_unit_gs)}</span>
            </li>
          ))}
        </ul>
        <dl className="space-y-1">
          <div className="flex justify-between"><dt className="text-carbon-500">Subtotal</dt><dd>{gs(venta.subtotal_gs)}</dd></div>
          {venta.descuento_gs > 0 && <div className="flex justify-between"><dt className="text-carbon-500">Descuento</dt><dd>−{gs(venta.descuento_gs)}</dd></div>}
          <div className="flex justify-between text-lg font-extrabold text-violeta"><dt>Total</dt><dd>{gs(venta.total_gs)}</dd></div>
          <div className="flex justify-between"><dt className="text-carbon-500">Pago</dt><dd>{nombreMedio(venta.medio_pago)}</dd></div>
          <div className="flex justify-between"><dt className="text-carbon-500">Canal</dt><dd>{nombreCanal(venta.canal)}</dd></div>
          {venta.clientes && <div className="flex justify-between"><dt className="text-carbon-500">Cliente</dt><dd>{venta.clientes.nombre}</dd></div>}
        </dl>
        {venta.nota && <p className="mt-3 text-[12px] text-carbon-500">{venta.nota}</p>}
      </section>

      <div className="mt-4 flex flex-wrap gap-2 print:hidden">
        <Link href="/vender/caja" className="btn-lima h-11 flex-1"><Plus className="h-4 w-4" /> Nueva venta</Link>
        <BotonImprimir />
        {!venta.anulada_en && <BotonAnular id={venta.id} numero={venta.numero} />}
      </div>
      {!venta.anulada_en && plan.facturacion && (
        <div className="mt-3 flex print:hidden">
          {factura ? (
            <Link href={`/vender/facturas/${factura.id}`} className="btn-secundario h-11 flex-1">Ver factura {factura.numero_completo}</Link>
          ) : (
            <FormFactura ventaId={venta.id} ruc={venta.clientes?.ci_ruc ?? ''} nombre={venta.clientes?.nombre ?? ''} />
          )}
        </div>
      )}
    </div>
  );
}
