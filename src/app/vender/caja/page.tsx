import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowDownLeft, ArrowUpRight, CalendarDays, Check, ChevronRight, History, Lock, type LucideIcon } from 'lucide-react';
import { requerirSesion } from '@/lib/sesion';
import { fechaHora, gs } from '@/lib/format';
import { planDelVendedor } from '@/lib/planes';
import { traerTodas } from '@/lib/panelVendedor';
import { nombreMedio } from '@/lib/ventaLocal';
import { Titulo } from '@/components/ui/Titulo';
import { Vacio } from '@/components/ui/Vacio';
import { PanelCaja } from './PanelCaja';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Caja' };

type Venta = { id: string; numero: number; total_gs: number; medio_pago: string; creado_en: string };
type Cobro = { id: string; venta_id: string; monto_gs: number; medio_pago: string; es_entrega: boolean; creado_en: string; ventas_locales: { numero: number } | null };
type Pago = { id: string; compra_id: string; monto_gs: number; creado_en: string; compras_mercaderia: { numero: number } | null };
type PagoGasto = { id: string; gasto_id: string; monto_gs: number; creado_en: string; gastos_tienda: { concepto: string } | null };
type Mov = { id: string; tipo: 'ingreso' | 'egreso'; monto_gs: number; concepto: string; creado_en: string };

export default async function Caja() {
  const { supabase, user } = await requerirSesion('/vender/caja');
  const { data: vendedor } = await supabase.from('vendedores').select('plan, plan_vence_en').eq('perfil_id', user.id).maybeSingle();
  if (!vendedor) redirect('/vender');
  const { plan } = await planDelVendedor(supabase, vendedor);

  if (!plan.punto_venta) {
    return (
      <div className="contenedor max-w-3xl pt-4 md:pt-8">
        <Titulo titulo="Caja y punto de venta" volver="/vender" />
        <Vacio
          icono={Lock}
          titulo="El punto de venta es parte del plan Profesional"
          texto="Registrá lo que vendés en tu local, por Instagram, WhatsApp o Facebook, al contado o en cuotas: descuenta stock, lleva la caja y tus clientes, y no paga comisión."
          accion={{ href: '/vender/suscripcion?plan=pro', label: 'Ver plan Profesional' }}
        />
      </div>
    );
  }

  const { data: turno } = await supabase.from('caja_turnos').select('id, abierta_en, monto_inicial_gs').eq('vendedor_id', user.id).is('cerrada_en', null).maybeSingle();

  let esperado = 0;
  let ventas: Venta[] = [];
  let cobros: Cobro[] = [];
  let movs: Mov[] = [];
  let pagos: Pago[] = [];
  let pagosGastos: PagoGasto[] = [];
  if (turno) {
    const [{ data: e }, vs, cs, { data: ms }, { data: ps }, { data: pg }] = await Promise.all([
      supabase.rpc('efectivo_esperado', { p_turno: turno.id }),
      traerTodas<Venta>((a, b) =>
        supabase.from('ventas_locales').select('id, numero, total_gs, medio_pago, creado_en').eq('turno_id', turno.id).is('anulada_en', null).order('creado_en', { ascending: false }).order('id').range(a, b),
      ),
      traerTodas<Cobro>((a, b) =>
        supabase.from('venta_cobros').select('id, venta_id, monto_gs, medio_pago, es_entrega, creado_en, ventas_locales(numero)').eq('turno_id', turno.id).is('anulado_en', null).order('creado_en', { ascending: false }).order('id').range(a, b),
      ),
      supabase.from('caja_movimientos').select('id, tipo, monto_gs, concepto, creado_en').eq('turno_id', turno.id).order('creado_en', { ascending: false }).limit(200),
      // Pagos a proveedores que salieron de esta caja (0106)
      supabase.from('compras_mercaderia_pagos').select('id, compra_id, monto_gs, creado_en, compras_mercaderia(numero)').eq('turno_id', turno.id).is('anulado_en', null).limit(200),
      // Gastos y sueldos que salieron de esta caja (0107)
      supabase.from('gastos_tienda_pagos').select('id, gasto_id, monto_gs, creado_en, gastos_tienda(concepto)').eq('turno_id', turno.id).is('anulado_en', null).limit(200),
    ]);
    esperado = Number(e ?? 0);
    ventas = vs;
    cobros = cs;
    movs = (ms ?? []) as Mov[];
    pagos = (ps ?? []) as unknown as Pago[];
    pagosGastos = (pg ?? []) as unknown as PagoGasto[];
  }

  // Lo que entró, por medio de pago. Las ventas a crédito no suman acá: suma cada cobro.
  const entro: Record<string, number> = {};
  for (const v of ventas) if (v.medio_pago !== 'credito') entro[v.medio_pago] = (entro[v.medio_pago] ?? 0) + v.total_gs;
  for (const c of cobros) entro[c.medio_pago] = (entro[c.medio_pago] ?? 0) + c.monto_gs;

  const historial: { id: string; icono: LucideIcon; texto: string; nota: string; monto: number; en: string; href?: string; sinCaja?: boolean }[] = [
    ...ventas.map((v) => ({
      id: v.id,
      icono: v.medio_pago === 'credito' ? CalendarDays : ArrowDownLeft,
      texto: `Venta #${v.numero}`,
      nota: nombreMedio(v.medio_pago),
      monto: v.total_gs,
      en: v.creado_en,
      href: `/vender/caja/venta/${v.id}`,
      sinCaja: v.medio_pago === 'credito',
    })),
    ...cobros.map((c) => ({
      id: c.id,
      icono: ArrowDownLeft,
      texto: `${c.es_entrega ? 'Entrega inicial' : 'Cobro de cuota'} · venta #${c.ventas_locales?.numero ?? ''}`,
      nota: nombreMedio(c.medio_pago),
      monto: c.monto_gs,
      en: c.creado_en,
      href: `/vender/caja/venta/${c.venta_id}`,
    })),
    ...pagos.map((p) => ({
      id: p.id,
      icono: ArrowUpRight,
      texto: `Pago de compra #${p.compras_mercaderia?.numero ?? ''}`,
      nota: 'Salida de efectivo',
      monto: -p.monto_gs,
      en: p.creado_en,
      href: `/vender/compras/${p.compra_id}`,
    })),
    ...pagosGastos.map((p) => ({
      id: p.id,
      icono: ArrowUpRight,
      texto: p.gastos_tienda?.concepto ?? 'Gasto',
      nota: 'Salida de efectivo',
      monto: -p.monto_gs,
      en: p.creado_en,
      href: `/vender/gastos/${p.gasto_id}`,
    })),
    ...movs.map((m) => ({
      id: m.id,
      icono: m.tipo === 'ingreso' ? ArrowDownLeft : ArrowUpRight,
      texto: m.concepto || (m.tipo === 'ingreso' ? 'Ingreso' : 'Egreso'),
      nota: m.tipo === 'ingreso' ? 'Ingreso de efectivo' : 'Salida de efectivo',
      monto: m.tipo === 'ingreso' ? m.monto_gs : -m.monto_gs,
      en: m.creado_en,
    })),
  ].sort((a, b) => b.en.localeCompare(a.en));

  return (
    <div className="contenedor max-w-lg pt-4 md:pt-8">
      <Titulo titulo="Caja" subtitulo="El efectivo y los cobros de tu tienda" volver="/vender" />
      <PanelCaja turno={turno} esperado={esperado} entro={entro} />

      <Link href="/vender/caja/nueva" className="btn mt-3 w-full bg-lima text-violeta-800 hover:bg-lima-600"><Check className="h-5 w-5" strokeWidth={3} /> Registrar venta</Link>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <Link href="/vender/caja/ventas" className="btn-secundario px-2 text-[13.5px]"><History className="h-4 w-4" /> Ventas y cierres</Link>
        <Link href="/vender/cobranzas" className="btn-secundario px-2 text-[13.5px]"><CalendarDays className="h-4 w-4" /> Cobranzas</Link>
      </div>

      {turno && (
        <section className="mt-6" aria-labelledby="turno">
          <h2 id="turno" className="mb-2 text-[16px] font-extrabold text-tinta">Movimientos de este turno</h2>
          {historial.length ? (
            <ul className="tarjeta divide-y divide-violeta-100 px-3.5">
              {historial.map((h) => {
                const fila = (
                  <>
                    <h.icono className={`h-5 w-5 shrink-0 ${h.monto < 0 ? 'text-error' : h.sinCaja ? 'text-violeta' : 'text-ok'}`} aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14px] font-bold text-tinta">{h.texto}</span>
                      <span className="block text-[12px] text-carbon-500">{h.nota} · {fechaHora(h.en)}</span>
                    </span>
                    <span className={`shrink-0 text-[14px] font-extrabold ${h.monto < 0 ? 'text-error' : 'text-tinta'}`}>{h.monto < 0 && '−'}{gs(Math.abs(h.monto))}</span>
                    {h.href && <ChevronRight className="h-4 w-4 shrink-0 text-violeta" aria-hidden />}
                  </>
                );
                return <li key={h.id}>{h.href ? <Link href={h.href} className="flex items-center gap-3 py-2.5">{fila}</Link> : <div className="flex items-center gap-3 py-2.5">{fila}</div>}</li>;
              })}
            </ul>
          ) : (
            <p className="tarjeta p-4 text-[13px] text-carbon-500">Todavía no hay movimientos en este turno.</p>
          )}
        </section>
      )}
    </div>
  );
}
