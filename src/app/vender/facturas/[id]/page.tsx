import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requerirSesion } from '@/lib/sesion';
import { gs } from '@/lib/format';
import { enLetras, fechaCorta, type Factura } from '@/lib/facturacion';
import { Aviso } from '@/components/ui/Aviso';
import { Titulo } from '@/components/ui/Titulo';
import { BotonAccion } from '@/app/admin/Boton';
import { BotonImprimir } from '@/app/vender/caja/venta/[id]/BotonImprimir';
import { anularFactura } from '@/app/vender/facturacion/actions';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Factura' };

type Item = { id: number; descripcion: string; cantidad: number; precio_unit_gs: number; iva: number; total_gs: number };
const num = (n: number) => (n ? n.toLocaleString('es-PY').replace(/,/g, '.') : '');

export default async function VerFactura({ params, searchParams }: { params: { id: string }; searchParams: { nueva?: string } }) {
  const { supabase, user } = await requerirSesion('/vender/facturas');
  const { data } = await supabase
    .from('facturas')
    .select('*, facturas_items(*), talonarios(tipo)')
    .eq('id', params.id)
    .eq('vendedor_id', user.id)
    .maybeSingle();
  if (!data) notFound();
  const f = data as unknown as Factura & { facturas_items: Item[]; talonarios: { tipo: string } | null };
  const items = [...f.facturas_items].sort((a, b) => a.id - b.id);
  const preimpreso = f.talonarios?.tipo !== 'autoimpresor';

  return (
    <div className="contenedor max-w-3xl pt-4 md:pt-8">
      <div className="space-y-3 print:hidden">
        <Titulo titulo={`Factura ${f.numero_completo}`} volver="/vender/facturas" />
        {f.anulada_en && <Aviso tipo="error">Factura anulada{f.motivo_anulacion ? `: ${f.motivo_anulacion}` : ''}.</Aviso>}
        {!f.anulada_en && searchParams.nueva && preimpreso && (
          <Aviso tipo="alerta">
            Completá a mano tu factura preimpresa <b>N° {f.numero_completo}</b> con estos datos. Quedó registrada en tu libro de ventas.
          </Aviso>
        )}
        {!f.anulada_en && searchParams.nueva && !preimpreso && <Aviso tipo="ok">Factura emitida. Imprimila y entregásela al cliente.</Aviso>}
      </div>

      <section className={`tarjeta mt-4 p-5 text-[13px] print:shadow-none ${f.anulada_en ? 'opacity-60' : ''}`}>
        <div className="grid gap-4 border-b border-carbon/20 pb-4 sm:grid-cols-[1fr_240px]">
          <div>
            <p className="text-lg font-extrabold">{f.emisor_razon_social}</p>
            {f.emisor_actividad && <p>{f.emisor_actividad}</p>}
            {f.emisor_direccion && <p>{f.emisor_direccion}</p>}
            {f.emisor_telefono && <p>Tel.: {f.emisor_telefono}</p>}
          </div>
          <div className="rounded-xl border border-carbon/30 p-3 text-center">
            <p>TIMBRADO N° <b>{f.timbrado}</b></p>
            <p className="text-[11px]">Vigencia: {fechaCorta(f.vigencia_desde)} al {fechaCorta(f.vigencia_hasta)}</p>
            <p>RUC: <b>{f.emisor_ruc}</b></p>
            <p className="mt-1 text-base font-extrabold">FACTURA</p>
            <p className="font-bold">N° {f.numero_completo}</p>
          </div>
        </div>

        <div className="grid gap-1 border-b border-carbon/20 py-3 sm:grid-cols-2">
          <p>Fecha de emisión: <b>{fechaCorta(f.fecha)}</b></p>
          <p>Condición de venta: <b>{f.condicion === 'credito' ? 'Crédito' : 'Contado'}</b></p>
          <p>RUC / CI: <b>{f.cliente_ruc === 'X' ? '—' : f.cliente_ruc}</b></p>
          <p>Nombre o razón social: <b>{f.cliente_razon_social}</b></p>
          {f.cliente_direccion && <p className="sm:col-span-2">Dirección: {f.cliente_direccion}</p>}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px]">
            <thead>
              <tr className="border-b border-carbon/20 text-left text-[11px] uppercase">
                <th className="py-2">Cant.</th>
                <th className="py-2">Descripción</th>
                <th className="py-2 text-right">Precio unit.</th>
                <th className="py-2 text-right">Exentas</th>
                <th className="py-2 text-right">5%</th>
                <th className="py-2 text-right">10%</th>
              </tr>
            </thead>
            <tbody>
              {items.map((i) => (
                <tr key={i.id} className="border-b border-carbon/5">
                  <td className="py-1.5">{i.cantidad}</td>
                  <td className="py-1.5">{i.descripcion}</td>
                  <td className="py-1.5 text-right">{num(i.precio_unit_gs)}</td>
                  <td className="py-1.5 text-right">{i.iva === 0 ? num(i.total_gs) : ''}</td>
                  <td className="py-1.5 text-right">{i.iva === 5 ? num(i.total_gs) : ''}</td>
                  <td className="py-1.5 text-right">{i.iva === 10 ? num(i.total_gs) : ''}</td>
                </tr>
              ))}
              <tr className="font-bold">
                <td className="py-2" colSpan={3}>Subtotales</td>
                <td className="py-2 text-right">{num(f.exenta_gs)}</td>
                <td className="py-2 text-right">{num(f.gravada_5_gs)}</td>
                <td className="py-2 text-right">{num(f.gravada_10_gs)}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="mt-2 space-y-1 border-t border-carbon/20 pt-3">
          <p className="flex justify-between text-base font-extrabold">
            <span>Total a pagar</span>
            <span>{gs(f.total_gs)}</span>
          </p>
          <p className="text-[12px]">Son guaraníes: {enLetras(f.total_gs)}.</p>
          <p className="text-[12px]">
            Liquidación del IVA: (5%) {gs(f.iva_5_gs)} · (10%) {gs(f.iva_10_gs)} · Total IVA {gs(f.iva_5_gs + f.iva_10_gs)}
          </p>
        </div>
      </section>

      <div className="mt-4 flex flex-wrap gap-2 print:hidden">
        <BotonImprimir />
        {f.venta_id && <Link href={`/vender/caja/venta/${f.venta_id}`} className="btn-secundario h-11 px-4">Ver la venta</Link>}
        {!f.anulada_en && (
          <BotonAccion accion={anularFactura} args={[f.id]} texto="Anular factura" clase="btn-secundario h-11 px-4 text-error" pedirTexto="Motivo de la anulación" />
        )}
      </div>
    </div>
  );
}
