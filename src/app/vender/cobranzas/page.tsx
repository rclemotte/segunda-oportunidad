import Link from 'next/link';
import { redirect } from 'next/navigation';
import { CalendarCheck, CalendarDays, Lock } from 'lucide-react';
import { requerirSesion } from '@/lib/sesion';
import { fecha, fechaHora, gs } from '@/lib/format';
import { planDelVendedor } from '@/lib/planes';
import { agruparDeudas, type CuotaPendiente } from '@/lib/negocio';
import { traerTodas } from '@/lib/panelVendedor';
import { cuandoVence, diaMes, nombreMedio, textoRecordatorio } from '@/lib/ventaLocal';
import { linkWhatsapp } from '@/lib/whatsapp';
import { Aviso } from '@/components/ui/Aviso';
import { Titulo } from '@/components/ui/Titulo';
import { Vacio } from '@/components/ui/Vacio';
import { AccionesCobro } from './AccionesCobro';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Cobranzas y cuotas' };

type Cobro = { id: string; venta_id: string; monto_gs: number; medio_pago: string; creado_en: string; ventas_locales: { numero: number; clientes: { nombre: string } | null } | null };

const VISTAS = [
  { v: 'todas', label: 'Todas' },
  { v: 'vencidas', label: 'Vencidas' },
  { v: 'proximas', label: 'Próximos 7 días' },
] as const;

export default async function Cobranzas({ searchParams }: { searchParams: { ver?: string } }) {
  const { supabase, user } = await requerirSesion('/vender/cobranzas');
  const { data: vendedor } = await supabase.from('vendedores').select('alias, plan, plan_vence_en').eq('perfil_id', user.id).maybeSingle();
  if (!vendedor) redirect('/vender');
  let falla = false;
  const [{ plan }, cuotas, { data: cobrosData }] = await Promise.all([
    planDelVendedor(supabase, vendedor),
    traerTodas<CuotaPendiente>(async (a, b) => {
      const r = await supabase.rpc('cuotas_pendientes').range(a, b);
      falla ||= !!r.error;
      return r;
    }),
    supabase
      .from('venta_cobros')
      .select('id, venta_id, monto_gs, medio_pago, creado_en, ventas_locales(numero, clientes(nombre))')
      .eq('vendedor_id', user.id)
      .is('anulado_en', null)
      .order('creado_en', { ascending: false })
      .limit(8),
  ]);
  const cobros = (cobrosData ?? []) as unknown as Cobro[];

  // Con el plan vencido no puede vender a crédito, pero sí terminar de cobrar lo que le deben
  if (!plan.punto_venta && !cuotas.length)
    return (
      <div className="contenedor max-w-3xl pt-4 md:pt-8">
        <Titulo titulo="Cobranzas y cuotas" volver="/vender" />
        <Vacio icono={Lock} titulo="Vendé en cuotas con el plan Profesional" texto="Registrá ventas a crédito, controlá los vencimientos y mandá recordatorios por WhatsApp." accion={{ href: '/vender/suscripcion?plan=pro', label: 'Ver plan Profesional' }} />
      </div>
    );

  const deudas = agruparDeudas(cuotas);
  const vista = VISTAS.find((x) => x.v === searchParams.ver)?.v ?? 'todas';
  const vencidas = deudas.filter((d) => d.dias < 0);
  const proximas = deudas.filter((d) => d.dias >= 0 && d.dias <= 7);
  const lista = vista === 'vencidas' ? vencidas : vista === 'proximas' ? proximas : deudas;
  const cantidad = { todas: deudas.length, vencidas: vencidas.length, proximas: proximas.length };
  const suma = (f: (c: CuotaPendiente) => boolean) => cuotas.filter(f).reduce((s, c) => s + c.saldo_gs, 0);

  return (
    <div className="contenedor max-w-lg pt-4 md:pt-8">
      <Titulo titulo="Cobranzas y cuotas" subtitulo="Lo que te deben tus clientes" volver="/vender" />
      {falla && <div className="mb-3"><Aviso tipo="alerta">No pudimos cargar tus cuotas. Probá de nuevo en unos minutos.</Aviso></div>}

      <section className="rounded-[24px] bg-degrade-violeta p-4 text-white shadow-flotante" aria-label="Resumen de cobranzas">
        <p className="text-[12.5px] text-white/75">Te deben en total</p>
        <p className="text-[clamp(24px,7vw,32px)] font-extrabold leading-tight">{gs(suma(() => true))}</p>
        <dl className="mt-3 grid grid-cols-[1.2fr_1.2fr_0.8fr] divide-x divide-white/20 border-t border-white/20 pt-3 text-center">
          {[
            ['Vencido', gs(suma((c) => c.dias < 0))],
            ['Próx. 7 días', gs(suma((c) => c.dias >= 0 && c.dias <= 7))],
            ['Deudores', String(new Set(deudas.map((d) => d.cliente_id ?? d.venta_id)).size)],
          ].map(([t, v]) => (
            <div key={t} className="min-w-0 px-1">
              <dt className="text-[11.5px] text-white/75">{t}</dt>
              <dd className="whitespace-nowrap text-[clamp(11.5px,3.6vw,16px)] font-extrabold">{v}</dd>
            </div>
          ))}
        </dl>
      </section>

      <nav className="sin-scroll -mx-4 mt-4 flex gap-1.5 overflow-x-auto px-4" aria-label="Filtrar cuotas">
        {VISTAS.map((x) => (
          <Link key={x.v} href={`/vender/cobranzas${x.v === 'todas' ? '' : `?ver=${x.v}`}`} scroll={false} aria-current={vista === x.v ? 'true' : undefined} className={`chip h-10 shrink-0 px-3.5 text-[13px] ${vista === x.v ? 'chip-activo' : ''}`}>
            {x.label} ({cantidad[x.v]})
          </Link>
        ))}
      </nav>

      {lista.length ? (
        <ul className="mt-3 space-y-2.5">
          {lista.map((d) => (
            <li key={d.venta_id} className="tarjeta rounded-2xl p-3.5">
              <Link href={`/vender/caja/venta/${d.venta_id}`} className="flex items-start justify-between gap-3">
                <span className="min-w-0">
                  <span className="block truncate text-[15px] font-extrabold text-tinta">{d.cliente}</span>
                  <span className="block text-[12.5px] text-carbon-500">
                    {d.vencidas > 1 ? `${d.vencidas} cuotas vencidas` : d.cuotas > 1 ? `Cuota ${d.numero} de ${d.cuotas}` : 'Pago único'} · venta #{d.venta_numero}
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="block text-[16px] font-extrabold text-tinta">{gs(d.toca_gs)}</span>
                  {d.saldo_venta_gs !== d.toca_gs && <span className="block text-[11.5px] text-carbon-500">debe {gs(d.saldo_venta_gs)}</span>}
                </span>
              </Link>
              <p className="mb-2.5 mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px]">
                <span className={`rounded-lg px-2 py-0.5 font-bold ${d.dias < 0 ? 'bg-error-bg text-error' : d.dias <= 3 ? 'bg-alerta-bg text-alerta' : 'bg-lila text-violeta-700'}`}>
                  {cuandoVence(d.dias)} ({diaMes(d.vence_el)})
                </span>
                {d.recordada_en && <span className="text-carbon-500">Recordado el {fecha(d.recordada_en)}</span>}
                {!d.telefono && d.cliente_id && <Link href={`/vender/clientes/${d.cliente_id}`} className="font-bold text-violeta underline">Agregar celular</Link>}
              </p>
              <AccionesCobro
                ventaId={d.venta_id}
                cuotaId={d.cuota_id}
                cliente={d.cliente}
                toca={d.toca_gs}
                saldo={d.saldo_venta_gs}
                whatsapp={linkWhatsapp(d.telefono, textoRecordatorio({ cliente: d.cliente, tienda: vendedor.alias, monto: d.toca_gs, numero: d.numero, cuotas: d.cuotas, vence: d.vence_el, dias: d.dias, vencidas: d.vencidas }))}
              />
            </li>
          ))}
        </ul>
      ) : (
        <div className="mt-3">
          {deudas.length ? (
            <Vacio icono={CalendarCheck} titulo={vista === 'vencidas' ? 'Nadie está atrasado' : 'Nada vence en los próximos 7 días'} />
          ) : (
            <Vacio icono={CalendarDays} titulo="Nadie te debe" texto="Cuando registres una venta y elijas «Crédito (cuotas)», acá ves cada vencimiento." accion={{ href: '/vender/caja/nueva', label: 'Registrar venta' }} />
          )}
        </div>
      )}

      {cobros.length > 0 && (
        <section className="mt-6" aria-labelledby="ultimos">
          <h2 id="ultimos" className="mb-2 text-[16px] font-extrabold text-tinta">Últimos cobros</h2>
          <ul className="tarjeta divide-y divide-violeta-100 px-3.5">
            {cobros.map((c) => (
              <li key={c.id}>
                <Link href={`/vender/caja/venta/${c.venta_id}`} className="flex items-center justify-between gap-3 py-2.5">
                  <span className="min-w-0">
                    <span className="block truncate text-[14px] font-bold">{c.ventas_locales?.clientes?.nombre ?? 'Sin cliente'}</span>
                    <span className="block text-[12px] text-carbon-500">{fechaHora(c.creado_en)} · {nombreMedio(c.medio_pago)}</span>
                  </span>
                  <b className="shrink-0 text-[14px] text-ok">+{gs(c.monto_gs)}</b>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
