import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Plus } from 'lucide-react';
import { requerirSesion } from '@/lib/sesion';
import { fechaHora, gs } from '@/lib/format';
import { Aviso } from '@/components/ui/Aviso';
import { Titulo } from '@/components/ui/Titulo';
import { cuandoVence, diaMes, hoyPy, nombreCanal, nombreMedio, textoRecordatorio } from '@/lib/ventaLocal';
import { linkWhatsapp } from '@/lib/whatsapp';
import { AccionesCobro, BotonAnularCobro } from '../../../cobranzas/AccionesCobro';
import { BotonAnular } from '../../BotonAnular';
import { QuienVendio } from './QuienVendio';
import { BotonImprimir } from './BotonImprimir';
import { textoTalle } from '@/lib/catalogo';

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
  clientes: { id: string; nombre: string; telefono: string } | null;
  ventas_locales_items: { id: string; titulo: string; talle: string; cantidad: number; precio_unit_gs: number }[];
};

type Cuota = { id: string; numero: number; vence_el: string; monto_gs: number; pagado_gs: number };
type Cobro = { id: string; monto_gs: number; medio_pago: string; es_entrega: boolean; nota: string; anulado_en: string | null; creado_en: string };

export default async function VentaLocal({ params, searchParams }: { params: { id: string }; searchParams: { nueva?: string } }) {
  const { supabase, user } = await requerirSesion('/vender/caja');
  const [{ data }, { data: v }, { data: equipo }, { data: quien }] = await Promise.all([
    supabase
      .from('ventas_locales')
      .select('id, numero, subtotal_gs, descuento_gs, total_gs, medio_pago, canal, nota, anulada_en, creado_en, clientes(id, nombre, telefono), ventas_locales_items(id, titulo, talle, cantidad, precio_unit_gs)')
      .eq('id', params.id)
      .eq('vendedor_id', user.id)
      .maybeSingle(),
    supabase.from('vendedores').select('alias, ciudad').eq('perfil_id', user.id).maybeSingle(),
    // Aparte de la venta: sin la 0107 solo falta este dato
    supabase.from('empleados_tienda').select('id, nombre, activo').eq('vendedor_id', user.id).order('nombre'),
    supabase.from('ventas_locales').select('empleado_id').eq('id', params.id).maybeSingle(),
  ]);
  if (!data) notFound();
  const empleados = (equipo ?? []).filter((e) => e.activo || e.id === quien?.empleado_id);
  const venta = data as unknown as Venta;

  let cuotas: Cuota[] = [];
  let cobros: Cobro[] = [];
  if (venta.medio_pago === 'credito') {
    const [{ data: q }, { data: c }] = await Promise.all([
      supabase.from('venta_cuotas').select('id, numero, vence_el, monto_gs, pagado_gs').eq('venta_id', venta.id).order('numero'),
      supabase.from('venta_cobros').select('id, monto_gs, medio_pago, es_entrega, nota, anulado_en, creado_en').eq('venta_id', venta.id).order('creado_en'),
    ]);
    cuotas = q ?? [];
    cobros = c ?? [];
  }
  const dias = (f: string) => Math.round((Date.parse(f) - Date.parse(hoyPy())) / 86400000);
  const pendientes = cuotas.filter((c) => c.pagado_gs < c.monto_gs);
  const saldoDe = (cs: Cuota[]) => cs.reduce((s, c) => s + c.monto_gs - c.pagado_gs, 0);
  const saldo = saldoDe(pendientes);
  const vencidas = pendientes.filter((c) => dias(c.vence_el) < 0);
  const toca = vencidas.length ? saldoDe(vencidas) : saldoDe(pendientes.slice(0, 1));

  return (
    <div className="contenedor max-w-lg pt-4 md:pt-8">
      <div className="print:hidden">
        <Titulo titulo={`Venta #${venta.numero}`} volver="/vender/caja/ventas" />
        {searchParams.nueva && (
          <div className="mb-4">
            <Aviso tipo="ok">Venta registrada. {saldo > 0 ? 'Ya actualizamos tu stock y sumamos las cuotas en Cobranzas.' : 'Ya actualizamos tu stock y tu caja.'}</Aviso>
          </div>
        )}
        {venta.anulada_en && (
          <div className="mb-4">
            <Aviso tipo="error">Venta anulada el {fechaHora(venta.anulada_en)}. El stock volvió al inventario.</Aviso>
          </div>
        )}
      </div>

      {!venta.anulada_en && empleados.length > 0 && <QuienVendio ventaId={venta.id} empleados={empleados} actual={quien?.empleado_id ?? null} />}

      <section className="tarjeta p-5 text-sm print:shadow-none">
        <div className="text-center">
          <p className="text-lg font-extrabold text-violeta">{v?.alias}</p>
          <p className="text-[12px] text-carbon-500">{v?.ciudad} · Comprobante interno, no válido como factura</p>
          <p className="mt-1 text-[12px] text-carbon-500">
            #{venta.numero} · {fechaHora(venta.creado_en)}
          </p>
        </div>
        <ul className="my-4 divide-y divide-carbon/5 border-y border-carbon/10">
          {venta.ventas_locales_items.map((i) => (
            <li key={i.id} className="flex justify-between gap-3 py-2">
              <span className="min-w-0">
                <span className="block truncate font-bold">{i.titulo}</span>
                <span className="text-[12px] text-carbon-500">
                  {i.cantidad} × {gs(i.precio_unit_gs)}{i.talle && ` · ${textoTalle(i.talle)}`}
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

      {cuotas.length > 0 && !venta.anulada_en && (
        <section className="tarjeta mt-4 p-4" aria-labelledby="cuotas">
          <div className="flex items-baseline justify-between gap-2">
            <h2 id="cuotas" className="text-[16px] font-extrabold text-tinta">Cuotas</h2>
            <p className="text-[13px] text-carbon-500">{saldo ? <>Debe <b className="text-tinta">{gs(saldo)}</b></> : <b className="text-ok">Pagada</b>}</p>
          </div>
          <ul className="mt-2 divide-y divide-violeta-100">
            {cuotas.map((c) => {
              const falta = c.monto_gs - c.pagado_gs;
              const d = dias(c.vence_el);
              return (
                <li key={c.id} className="flex items-center justify-between gap-3 py-2.5 text-[13.5px]">
                  <span>
                    <b className="block">Cuota {c.numero} · {diaMes(c.vence_el)}</b>
                    <span className={`text-[12px] ${falta && d < 0 ? 'font-bold text-error' : 'text-carbon-500'}`}>
                      {!falta ? 'Pagada' : `${cuandoVence(d)}${c.pagado_gs ? ` · pagó ${gs(c.pagado_gs)}` : ''}`}
                    </span>
                  </span>
                  <b className={falta ? 'text-tinta' : 'text-ok'}>{gs(falta || c.monto_gs)}</b>
                </li>
              );
            })}
          </ul>
          {saldo > 0 && (
            <div className="mt-3 print:hidden">
              <AccionesCobro
                ventaId={venta.id}
                cuotaId={pendientes[0].id}
                cliente={venta.clientes?.nombre ?? 'cliente'}
                toca={toca}
                saldo={saldo}
                whatsapp={
                  venta.clientes &&
                  linkWhatsapp(
                    venta.clientes.telefono,
                    textoRecordatorio({ cliente: venta.clientes.nombre, tienda: v?.alias ?? 'la tienda', monto: toca, numero: pendientes[0].numero, cuotas: cuotas.length, vence: pendientes[0].vence_el, dias: dias(pendientes[0].vence_el), vencidas: vencidas.length }),
                  )
                }
              />
            </div>
          )}
        </section>
      )}

      {cobros.length > 0 && (
        <section className="tarjeta mt-4 p-4" aria-labelledby="cobros">
          <h2 id="cobros" className="text-[16px] font-extrabold text-tinta">Pagos recibidos</h2>
          <ul className="mt-1 divide-y divide-violeta-100">
            {cobros.map((c) => (
              <li key={c.id} className={`flex items-center gap-3 py-2.5 text-[13.5px] ${c.anulado_en ? 'opacity-50' : ''}`}>
                <span className="min-w-0 flex-1">
                  <b className="block">{c.es_entrega ? 'Entrega inicial' : 'Pago de cuotas'}{c.anulado_en && ' (anulado)'}</b>
                  <span className="block text-[12px] text-carbon-500">{fechaHora(c.creado_en)} · {nombreMedio(c.medio_pago)}{c.nota && ` · ${c.nota}`}</span>
                </span>
                <b className={c.anulado_en ? 'line-through' : 'text-ok'}>{gs(c.monto_gs)}</b>
                {!c.anulado_en && !c.es_entrega && !venta.anulada_en && <span className="print:hidden"><BotonAnularCobro id={c.id} monto={c.monto_gs} /></span>}
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="mt-4 flex flex-wrap gap-2 print:hidden">
        <Link href="/vender/caja/nueva" className="btn-acento h-11 flex-1"><Plus className="h-4 w-4" /> Nueva venta</Link>
        <BotonImprimir />
        {!venta.anulada_en && <BotonAnular id={venta.id} numero={venta.numero} cobrado={cobros.reduce((s, c) => s + (c.anulado_en ? 0 : c.monto_gs), 0)} />}
      </div>
    </div>
  );
}
