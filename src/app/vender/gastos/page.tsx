import Link from 'next/link';
import { ChevronLeft, ChevronRight, Plus, Receipt } from 'lucide-react';
import { sesionCompras } from '@/lib/compras';
import { CAMPOS_GASTO, debeGasto, mesValido, nombreMes, PESTANAS_FINANZAS, sumarMeses, ultimoDia, type Gasto } from '@/lib/gastos';
import { gs } from '@/lib/format';
import { traerTodas } from '@/lib/panelVendedor';
import { hoyPy } from '@/lib/ventaLocal';
import { Aviso } from '@/components/ui/Aviso';
import { Pestanas } from '@/components/ui/Pestanas';
import { Titulo } from '@/components/ui/Titulo';
import { Vacio } from '@/components/ui/Vacio';
import { SinPlan } from '@/components/vendedor/SinPlan';
import { ListaGastos } from './ListaGastos';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Gastos' };

export default async function Gastos({ searchParams }: { searchParams: { mes?: string; ver?: string } }) {
  const { supabase, user, incluido } = await sesionCompras('/vender/gastos');
  if (!incluido) return <SinPlan titulo="Gastos" texto="Alquiler, luz, sueldos, impuestos: cargá lo que gasta tu tienda, con vencimientos y comprobantes, y mirá cuánto ganás de verdad." />;

  const mes = mesValido(searchParams.mes);
  let falla = false;
  const [delMes, pendientes] = await Promise.all([
    traerTodas<Gasto>(async (a, b) => {
      const r = await supabase.from('gastos_tienda').select(CAMPOS_GASTO).eq('vendedor_id', user.id).gte('fecha', `${mes}-01`).lte('fecha', ultimoDia(mes)).order('fecha', { ascending: false }).order('id').range(a, b);
      falla ||= !!r.error;
      return r;
    }),
    // Lo que se debe, de cualquier mes
    traerTodas<Gasto>((a, b) => supabase.from('gastos_tienda').select(CAMPOS_GASTO).eq('vendedor_id', user.id).is('anulado_en', null).order('vence_el').order('id').range(a, b)).then((todos) => todos.filter((g) => debeGasto(g) > 0)),
  ]);
  const vigentes = delMes.filter((g) => !g.anulado_en);
  const hoy = hoyPy();
  const vencido = pendientes.filter((g) => g.vence_el && g.vence_el < hoy).reduce((s, g) => s + debeGasto(g), 0);
  const soloPendientes = searchParams.ver === 'pendientes';
  const lista = soloPendientes ? pendientes : delMes;

  return (
    <div className="contenedor max-w-lg pt-4 md:pt-8">
      <Titulo titulo="Gastos" subtitulo="Lo que cuesta tener la tienda abierta" volver="/vender" />
      <Pestanas etiqueta="Secciones de finanzas" activa="gastos" pestanas={PESTANAS_FINANZAS} />
      {falla && <div className="mb-3"><Aviso tipo="alerta">No pudimos cargar tus gastos. Probá de nuevo en unos minutos.</Aviso></div>}

      <section className="rounded-[24px] bg-degrade-violeta p-4 text-white shadow-flotante" aria-label="Resumen de gastos">
        <div className="flex items-center justify-between">
          <Link href={`/vender/gastos?mes=${sumarMeses(mes, -1)}`} aria-label="Mes anterior" className="-ml-2 grid h-10 w-10 place-items-center"><ChevronLeft className="h-5 w-5" /></Link>
          <span className="text-[13.5px] font-bold">{nombreMes(mes)}</span>
          <Link href={`/vender/gastos?mes=${sumarMeses(mes, 1)}`} aria-label="Mes siguiente" className="-mr-2 grid h-10 w-10 place-items-center"><ChevronRight className="h-5 w-5" /></Link>
        </div>
        <p className="text-center text-[clamp(24px,7vw,32px)] font-extrabold leading-tight">{gs(vigentes.reduce((s, g) => s + g.monto_gs, 0))}</p>
        <dl className="mt-3 grid grid-cols-2 divide-x divide-white/20 border-t border-white/20 pt-3 text-center">
          {[['Por pagar', gs(pendientes.reduce((s, g) => s + debeGasto(g), 0))], ['Vencido', gs(vencido)]].map(([t, v]) => (
            <div key={t} className="min-w-0 px-1"><dt className="text-[11.5px] text-white/75">{t}</dt><dd className="whitespace-nowrap text-[clamp(13px,3.8vw,16px)] font-extrabold">{v}</dd></div>
          ))}
        </dl>
      </section>

      <Link href="/vender/gastos/nuevo" className="btn mt-3 w-full bg-lima text-violeta-800 hover:bg-lima-600"><Plus className="h-5 w-5" strokeWidth={3} /> Registrar gasto</Link>

      <nav className="mt-5 flex flex-wrap gap-1.5" aria-label="Filtrar gastos">
        {[{ v: '', label: nombreMes(mes).split(' ')[0], n: delMes.length }, { v: 'pendientes', label: 'Por pagar', n: pendientes.length }].map((x) => {
          const activo = soloPendientes === (x.v === 'pendientes');
          return <Link key={x.v} href={`/vender/gastos?mes=${mes}${x.v && `&ver=${x.v}`}`} scroll={false} aria-current={activo ? 'true' : undefined} className={`chip h-10 px-3.5 text-[13px] ${activo ? 'chip-activo' : ''}`}>{x.label} ({x.n})</Link>;
        })}
      </nav>
      <div className="mt-3">
        {lista.length ? <ListaGastos gastos={lista} /> : <Vacio icono={Receipt} titulo={soloPendientes ? 'No tenés gastos por pagar' : 'Sin gastos en este mes'} texto={soloPendientes ? undefined : 'Empezá por los fijos, como el alquiler: si marcás que se repite, se carga solo todos los meses.'} />}
      </div>
      <p className="mt-3 text-[12.5px] leading-snug text-carbon-500">La mercadería va en <Link href="/vender/compras" className="font-bold text-violeta underline">Compras</Link> y los sueldos se arman solos en <Link href="/vender/empleados" className="font-bold text-violeta underline">Empleados</Link>.</p>
    </div>
  );
}
