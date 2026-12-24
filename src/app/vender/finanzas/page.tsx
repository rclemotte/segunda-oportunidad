import Link from 'next/link';
import { ChevronRight, HandCoins, Receipt, Truck, Wallet, type LucideIcon } from 'lucide-react';
import { sesionCompras } from '@/lib/compras';
import { mesValido, nombreCategoriaGasto, nombreMes, PESTANAS_FINANZAS, sumarMeses, ultimoDia } from '@/lib/gastos';
import { gs } from '@/lib/format';
import { cobrosFrenados } from '@/lib/panelVendedor';
import { cargarPorPagar, cargarResumen, type Finanzas } from '@/lib/negocio';
import { hoyPy, nombreCanal } from '@/lib/ventaLocal';
import { Aviso } from '@/components/ui/Aviso';
import { Pestanas } from '@/components/ui/Pestanas';
import { Titulo } from '@/components/ui/Titulo';
import { SinPlan } from '@/components/vendedor/SinPlan';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Finanzas' };

const PERIODOS = [
  { v: 'mes', label: 'Este mes' },
  { v: 'anterior', label: 'Mes pasado' },
  { v: 'trimestre', label: '3 meses' },
  { v: 'anio', label: 'Este año' },
];
const signo = (n: number) => `${n < 0 ? '−' : ''}${gs(Math.abs(n))}`;

export default async function VerFinanzas({ searchParams }: { searchParams: { periodo?: string } }) {
  const { supabase, user, incluido } = await sesionCompras('/vender/finanzas');
  if (!incluido) return <SinPlan titulo="Finanzas" texto="Mirá cuánto ganás de verdad: lo que vendés por todos tus canales, menos el costo, las comisiones y los gastos." />;

  const mes = mesValido();
  const periodo = PERIODOS.find((p) => p.v === searchParams.periodo)?.v ?? 'mes';
  const [desdeMes, hastaMes] = periodo === 'anterior' ? [sumarMeses(mes, -1), sumarMeses(mes, -1)] : periodo === 'trimestre' ? [sumarMeses(mes, -2), mes] : periodo === 'anio' ? [`${mes.slice(0, 4)}-01`, mes] : [mes, mes];
  const [{ data, error }, resumen, porPagar, frenados, { data: vendedor }, { data: cuenta }] = await Promise.all([
    supabase.rpc('finanzas_negocio', { p_desde: `${desdeMes}-01`, p_hasta: ultimoDia(hastaMes) }),
    cargarResumen(supabase),
    cargarPorPagar(supabase),
    cobrosFrenados(supabase, user.id),
    supabase.from('vendedores').select('estado_kyc').eq('perfil_id', user.id).maybeSingle(),
    supabase.from('cuentas_cobro').select('vendedor_id').eq('vendedor_id', user.id).maybeSingle(),
  ]);
  // Lo mismo que prende la alerta de Finanzas en el panel
  const problema = !cuenta ? 'Falta tu cuenta de cobro' : vendedor?.estado_kyc === 'rechazado' ? 'Revisá tus datos' : frenados ? 'Tenés un cobro frenado' : '';
  if (error || !data)
    return (
      <div className="contenedor max-w-lg pt-4 md:pt-8">
        <Titulo titulo="Finanzas" volver="/vender" />
        <Aviso tipo="alerta">No pudimos calcular tus finanzas. Mientras tanto podés ver <Link href="/vender/cobros" className="font-bold underline">tus cobros de Pasamanos</Link>.</Aviso>
      </div>
    );
  const f = data as Finanzas;
  const bruta = f.ventas - f.costo;
  const neta = bruta - f.comisiones - f.gastos;
  const categorias = Object.entries(f.por_categoria).sort((a, b) => b[1] - a[1]);
  const canales = Object.entries(f.canales).sort((a, b) => b[1] - a[1]);
  const topeMes = Math.max(1, ...f.meses.map((m) => Math.abs(m.neta)));
  const cuentas: { titulo: string; valor: number; nota: string; alerta?: boolean; href: string; icono: LucideIcon }[] = [
    { titulo: 'Te deben tus clientes', valor: resumen?.por_cobrar ?? 0, nota: resumen?.vencido ? `${gs(resumen.vencido)} vencido` : 'Cuotas pendientes', alerta: !!resumen?.vencido, href: '/vender/cobranzas', icono: HandCoins },
    { titulo: 'Debés a proveedores', valor: porPagar?.por_pagar ?? 0, nota: porPagar?.por_pagar_vencido ? `${gs(porPagar.por_pagar_vencido)} vencido` : 'Compras sin pagar', alerta: !!porPagar?.por_pagar_vencido, href: '/vender/compras?ver=deudas', icono: Truck },
    { titulo: 'Debés en gastos y sueldos', valor: porPagar?.gastos ?? 0, nota: porPagar?.gastos_vencido ? `${gs(porPagar.gastos_vencido)} vencido` : 'Todavía sin pagar', alerta: !!porPagar?.gastos_vencido, href: '/vender/gastos?ver=pendientes', icono: Receipt },
  ];

  return (
    <div className="contenedor max-w-lg pt-4 md:pt-8">
      <Titulo titulo="Finanzas" subtitulo="Cuánto ganás de verdad" volver="/vender" />
      <Pestanas etiqueta="Secciones de finanzas" activa="resumen" pestanas={PESTANAS_FINANZAS} />
      <nav className="mb-3 flex flex-wrap gap-1.5" aria-label="Período">
        {PERIODOS.map((p) => <Link key={p.v} href={`/vender/finanzas?periodo=${p.v}`} scroll={false} aria-current={periodo === p.v ? 'true' : undefined} className={`chip h-10 px-3 text-[12.5px] ${periodo === p.v ? 'chip-activo' : ''}`}>{p.label}</Link>)}
      </nav>

      <section className="tarjeta overflow-hidden" aria-label="Resultado del período">
        <div className="bg-degrade-violeta p-4 text-center text-white">
          <p className="text-[12.5px] text-white/75">{neta < 0 ? 'Pérdida' : 'Ganancia neta'} · {desdeMes === hastaMes ? nombreMes(desdeMes) : `${nombreMes(desdeMes).split(' ')[0]} a ${nombreMes(hastaMes).toLowerCase()}`}</p>
          <p className="text-[clamp(26px,8vw,36px)] font-extrabold leading-tight">{signo(neta)}</p>
          {f.ventas > 0 && <p className="text-[12.5px] text-white/75">{Math.round((neta / f.ventas) * 100)}% de lo que vendiste</p>}
        </div>
        <dl className="px-4 py-3 text-[14px]">
          <Linea t="Ventas" v={f.ventas} nota={`${f.cantidad} en todos tus canales`} href="/vender/caja/ventas" />
          <Linea t="Costo de lo vendido" v={-f.costo} />
          <Linea t="Utilidad bruta" v={bruta} fuerte />
          <Linea t="Comisión de Pasamanos" v={-f.comisiones} />
          <Linea t="Gastos y sueldos" v={-f.gastos} href="/vender/gastos" />
          <Linea t="Utilidad neta" v={neta} fuerte />
        </dl>
      </section>
      {f.sin_costo > 0 && (
        <div className="mt-3"><Aviso tipo="alerta">{f.sin_costo === 1 ? 'A 1 unidad vendida le falta' : `A ${f.sin_costo} unidades vendidas les falta`} el costo, así que la ganancia real es menor. <Link href="/vender/inventario" className="font-bold underline">Cargalo en Inventario</Link>.</Aviso></div>
      )}

      <section className="mt-5" aria-labelledby="cuentas">
        <h2 id="cuentas" className="mb-2 text-[16px] font-extrabold text-tinta">Por cobrar y por pagar, hoy</h2>
        <ul className="tarjeta divide-y divide-violeta-100 px-3.5">
          {cuentas.map(({ titulo, valor, nota, alerta, href, icono: Icono }) => (
            <li key={titulo}><Link href={href} className="flex items-center gap-3 py-2.5">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-lila text-violeta"><Icono className="h-5 w-5" aria-hidden /></span>
              <span className="min-w-0 flex-1"><span className="block text-[13.5px] font-bold leading-tight text-tinta">{titulo}</span><span className={`block text-[12px] ${alerta ? 'font-bold text-error' : 'text-carbon-500'}`}>{valor ? nota : 'Nada pendiente'}</span></span>
              <b className="shrink-0 text-[14px]">{gs(valor)}</b><ChevronRight className="h-4 w-4 shrink-0 text-violeta" aria-hidden />
            </Link></li>
          ))}
          <li><Link href="/vender/cobros" className="flex min-h-[52px] items-center gap-3 text-[13.5px] font-bold text-violeta"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-lila"><Wallet className="h-5 w-5" aria-hidden /></span><span className="flex-1">Lo que te transfiere Pasamanos{problema && <span className="block text-[12px] text-error">{problema}</span>}</span><ChevronRight className="h-4 w-4" aria-hidden /></Link></li>
        </ul>
      </section>

      <Desglose titulo="En qué se fue la plata" total={f.gastos} filas={categorias.map(([v, n]) => [nombreCategoriaGasto(v), n])} vacio="Todavía no cargaste gastos en este período." />
      <Desglose titulo="Por dónde vendiste" total={f.ventas} filas={canales.map(([v, n]) => [nombreCanal(v), n])} vacio="Sin ventas en este período." />

      <section className="mt-5" aria-labelledby="meses">
        <h2 id="meses" className="mb-2 text-[16px] font-extrabold text-tinta">Ganancia neta por mes</h2>
        <ul className="tarjeta space-y-3 p-4">
          {f.meses.map((m) => (
            <li key={m.mes}>
              <div className="flex justify-between text-[13px]"><span className="text-carbon-500">{nombreMes(m.mes)}{m.mes.slice(0, 7) === hoyPy().slice(0, 7) && ', hasta hoy'}</span><b className={m.neta < 0 ? 'text-error' : 'text-tinta'}>{signo(m.neta)}</b></div>
              <Barra parte={Math.abs(m.neta) / topeMes} negativa={m.neta < 0} />
            </li>
          ))}
        </ul>
      </section>
      <p className="mt-4 text-[12.5px] leading-snug text-carbon-500">Cada venta y cada gasto cuentan una sola vez, en su fecha, aunque los cobres o los pagues después. La mercadería que comprás se descuenta cuando la vendés.</p>
    </div>
  );
}

function Linea({ t, v, nota, fuerte, href }: { t: string; v: number; nota?: string; fuerte?: boolean; href?: string }) {
  return (
    <div className={`flex items-baseline justify-between gap-3 py-1.5 ${fuerte ? 'border-y border-violeta-100 font-extrabold text-tinta last:border-b-0' : ''}`}>
      <dt className={fuerte ? '' : 'text-carbon-500'}>{href ? <Link href={href} className="underline decoration-violeta-200 underline-offset-4">{t}</Link> : t}{nota && <span className="block text-[11.5px]">{nota}</span>}</dt>
      <dd className={`whitespace-nowrap ${fuerte ? (v < 0 ? 'text-error' : '') : 'font-bold'}`}>{signo(v)}</dd>
    </div>
  );
}

/** Barra de magnitud: el número siempre va escrito al lado */
function Barra({ parte, negativa }: { parte: number; negativa?: boolean }) {
  return <span className="mt-1 block h-2 rounded bg-lila" aria-hidden><span className={`block h-2 rounded ${negativa ? 'bg-error' : 'bg-violeta'}`} style={{ width: `${Math.max(parte > 0 ? 1.5 : 0, parte * 100)}%` }} /></span>;
}

function Desglose({ titulo, total, filas, vacio }: { titulo: string; total: number; filas: [string, number][]; vacio: string }) {
  return (
    <section className="mt-5">
      <h2 className="mb-2 text-[16px] font-extrabold text-tinta">{titulo}</h2>
      {filas.length ? (
        <ul className="tarjeta space-y-3 p-4">
          {filas.map(([t, n]) => (
            <li key={t}>
              <div className="flex justify-between gap-2 text-[13px]"><span className="min-w-0 text-carbon-500">{t}</span><span className="whitespace-nowrap"><b className="text-tinta">{gs(n)}</b> <span className="text-carbon-500">{Math.round((n / Math.max(1, total)) * 100)}%</span></span></div>
              <Barra parte={n / Math.max(1, filas[0][1])} />
            </li>
          ))}
        </ul>
      ) : <p className="tarjeta p-4 text-[13px] text-carbon-500">{vacio}</p>}
    </section>
  );
}
