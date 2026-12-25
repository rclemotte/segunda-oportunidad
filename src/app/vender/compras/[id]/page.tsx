import Link from 'next/link';
import { notFound } from 'next/navigation';
import { MessageCircle } from 'lucide-react';
import { debeCompra, sesionCompras, unidades } from '@/lib/compras';
import { fecha, fechaHora, gs } from '@/lib/format';
import { cuandoVence, diaMes, hoyPy, nombreMedio } from '@/lib/ventaLocal';
import { linkWhatsapp } from '@/lib/whatsapp';
import { Aviso } from '@/components/ui/Aviso';
import { Titulo } from '@/components/ui/Titulo';
import { BotonConfirmar, RegistrarPago } from '@/components/vendedor/Pagos';
import { anularCompra, anularPagoCompra, pagarCompra } from '../actions';
import { textoTalle } from '@/lib/catalogo';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Compra' };

type Detalle = {
  id: string; numero: number; fecha: string; factura: string; total_gs: number; pagado_gs: number; vence_el: string | null; nota: string; anulada_en: string | null; creado_en: string;
  proveedores_tienda: { nombre: string; telefono: string } | null;
  compras_mercaderia_items: { id: string; prenda_id: string | null; titulo: string; talle: string; color: string; cantidad: number; costo_unit_gs: number; prendas: { fotos: string[] } | null }[];
  compras_mercaderia_pagos: { id: string; monto_gs: number; medio_pago: string; turno_id: string | null; anulado_en: string | null; creado_en: string }[];
};

export default async function VerCompra({ params, searchParams }: { params: { id: string }; searchParams: { nueva?: string } }) {
  const { supabase, user } = await sesionCompras('/vender/compras');
  const [{ data }, { data: turno }] = await Promise.all([
    supabase
      .from('compras_mercaderia')
      .select('id, numero, fecha, factura, total_gs, pagado_gs, vence_el, nota, anulada_en, creado_en, proveedores_tienda(nombre, telefono), compras_mercaderia_items(id, prenda_id, titulo, talle, color, cantidad, costo_unit_gs, prendas(fotos)), compras_mercaderia_pagos(id, monto_gs, medio_pago, turno_id, anulado_en, creado_en)')
      .eq('id', params.id)
      .eq('vendedor_id', user.id)
      .maybeSingle(),
    supabase.from('caja_turnos').select('id').eq('vendedor_id', user.id).is('cerrada_en', null).maybeSingle(),
  ]);
  if (!data) notFound();
  const c = data as unknown as Detalle;
  const debe = debeCompra(c);
  const dias = c.vence_el ? Math.round((Date.parse(c.vence_el) - Date.parse(hoyPy())) / 86400000) : null;
  const sinPublicar = c.compras_mercaderia_items.filter((i) => i.prendas && !i.prendas.fotos.length).length;
  const w = linkWhatsapp(c.proveedores_tienda?.telefono);
  const pagos = [...c.compras_mercaderia_pagos].sort((a, b) => a.creado_en.localeCompare(b.creado_en));

  return (
    <div className="contenedor max-w-lg pt-4 md:pt-8">
      <Titulo titulo={`Compra #${c.numero}`} subtitulo={fecha(c.fecha)} volver="/vender/compras" />
      <div className="mb-4 space-y-2 empty:hidden">
        {searchParams.nueva && !c.anulada_en && <Aviso tipo="ok">Compra registrada. Sumamos {unidades(c.compras_mercaderia_items)} unidades a tu inventario{debe > 0 && ' y te avisamos antes del vencimiento'}.</Aviso>}
        {c.anulada_en && <Aviso tipo="error">Compra anulada el {fechaHora(c.anulada_en)}. Las unidades salieron del inventario.</Aviso>}
        {!c.anulada_en && sinPublicar > 0 && (
          <Aviso tipo="info">
            {sinPublicar === 1 ? 'Hay 1 producto sin publicar.' : `Hay ${sinPublicar} productos sin publicar.`} Ya los podés vender en tu local. Para que se vean en Pasamanos, <Link href="/vender/inventario?filtro=sin-publicar" className="font-bold underline">cargales fotos</Link>.
          </Aviso>
        )}
      </div>

      <section className="tarjeta p-4" aria-label="Pago">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-[16px] font-extrabold text-tinta">{c.proveedores_tienda?.nombre ?? 'Sin proveedor'}</p>
            {c.factura && <p className="text-[12.5px] text-carbon-500">Factura {c.factura}</p>}
          </div>
          {w && <a href={w} target="_blank" rel="noreferrer" className="btn-secundario h-11 shrink-0 px-3 text-[13.5px]"><MessageCircle className="h-4 w-4" /> WhatsApp</a>}
        </div>
        <dl className="mt-3 space-y-1.5 border-t border-violeta-100 pt-3 text-[14px]">
          <div className="flex justify-between"><dt className="text-carbon-500">Total</dt><dd className="font-bold">{gs(c.total_gs)}</dd></div>
          {!c.anulada_en && <div className="flex justify-between"><dt className="text-carbon-500">Pagado</dt><dd className="font-bold">{gs(c.pagado_gs)}</dd></div>}
          {debe > 0 && (
            <div className="flex items-baseline justify-between text-[17px]">
              <dt className="font-bold">Debés</dt>
              <dd className="font-extrabold text-violeta">{gs(debe)}</dd>
            </div>
          )}
        </dl>
        {debe > 0 && dias !== null && <p className={`mt-1 text-right text-[12.5px] font-bold ${dias < 0 ? 'text-error' : dias <= 3 ? 'text-alerta' : 'text-carbon-500'}`}>{cuandoVence(dias)} ({diaMes(c.vence_el!)})</p>}
        {debe > 0 && <div className="mt-3"><RegistrarPago titulo="Pagar al proveedor" debe={debe} cajaAbierta={!!turno} pagar={pagarCompra.bind(null, c.id)} /></div>}
      </section>

      <section className="tarjeta mt-4 p-4" aria-labelledby="items">
        <h2 id="items" className="text-[16px] font-extrabold text-tinta">Productos</h2>
        <ul className="mt-1 divide-y divide-violeta-100">
          {c.compras_mercaderia_items.map((i) => (
            <li key={i.id}>
              <Link href={i.prenda_id ? `/vender/inventario/${i.prenda_id}` : '#items'} className="flex items-center justify-between gap-3 py-2.5 text-[14px]">
                <span className="min-w-0"><b className="block truncate">{i.titulo}</b><span className="block text-[12px] text-carbon-500">{textoTalle(i.talle)}{i.color && ` · ${i.color}`} · {i.cantidad} × {gs(i.costo_unit_gs)}</span></span>
                <b className="shrink-0">{gs(i.cantidad * i.costo_unit_gs)}</b>
              </Link>
            </li>
          ))}
        </ul>
        {c.nota && <p className="mt-2 text-[12.5px] text-carbon-500">{c.nota}</p>}
      </section>

      {pagos.length > 0 && (
        <section className="tarjeta mt-4 p-4" aria-labelledby="pagos">
          <h2 id="pagos" className="text-[16px] font-extrabold text-tinta">Pagos</h2>
          <ul className="mt-1 divide-y divide-violeta-100">
            {pagos.map((g) => (
              <li key={g.id} className={`flex items-center gap-3 py-2.5 text-[13.5px] ${g.anulado_en ? 'opacity-50' : ''}`}>
                <span className="min-w-0 flex-1"><b className="block">{nombreMedio(g.medio_pago)}{g.anulado_en && ' (anulado)'}</b><span className="block text-[12px] text-carbon-500">{fechaHora(g.creado_en)}{g.turno_id && ' · salió de la caja'}</span></span>
                <b className={g.anulado_en ? 'line-through' : ''}>{gs(g.monto_gs)}</b>
                {!g.anulado_en && !c.anulada_en && <BotonConfirmar chico pregunta={`¿Anular el pago de ${gs(g.monto_gs)}? Vuelve a quedar por pagar.`} accion={anularPagoCompra.bind(null, g.id)}>Anular</BotonConfirmar>}
              </li>
            ))}
          </ul>
        </section>
      )}

      {!c.anulada_en && (
        <div className="mt-4">
          <BotonConfirmar accion={anularCompra.bind(null, c.id)} pregunta={`¿Anular la compra #${c.numero}? Salen del inventario las ${unidades(c.compras_mercaderia_items)} unidades que entraron${c.pagado_gs ? ' y se anulan los pagos' : ''}.`}>Anular compra</BotonConfirmar>
        </div>
      )}
    </div>
  );
}
