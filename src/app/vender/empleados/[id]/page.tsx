import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChevronRight, MessageCircle } from 'lucide-react';
import { sesionCompras } from '@/lib/compras';
import { CAMPOS_EMPLEADO, CAMPOS_GASTO, nombreMes, type Empleado, type Gasto } from '@/lib/gastos';
import { fecha, gs } from '@/lib/format';
import { traerTodas } from '@/lib/panelVendedor';
import { diaMes, hoyPy } from '@/lib/ventaLocal';
import { linkWhatsapp } from '@/lib/whatsapp';
import { Titulo } from '@/components/ui/Titulo';
import { EstadoGasto } from '../../gastos/ListaGastos';
import { BotonEmpleado } from '../FormEmpleado';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Empleado' };

type Venta = { id: string; numero: number; total_gs: number; comision_empleado_gs: number; creado_en: string };
const MOSTRAR = 20;

export default async function VerEmpleado({ params }: { params: { id: string } }) {
  const { supabase, user } = await sesionCompras('/vender/empleados');
  const mes = hoyPy().slice(0, 7);
  const [{ data }, { data: sueldosData }, ventas] = await Promise.all([
    supabase.from('empleados_tienda').select(CAMPOS_EMPLEADO).eq('id', params.id).eq('vendedor_id', user.id).maybeSingle(),
    supabase.from('gastos_tienda').select(CAMPOS_GASTO).eq('empleado_id', params.id).eq('vendedor_id', user.id).is('anulado_en', null).order('fecha', { ascending: false }).limit(24),
    traerTodas<Venta>((a, b) =>
      supabase.from('ventas_locales').select('id, numero, total_gs, comision_empleado_gs, creado_en').eq('empleado_id', params.id).eq('vendedor_id', user.id).is('anulada_en', null).gte('creado_en', `${mes}-01T00:00:00-03:00`).order('creado_en', { ascending: false }).order('id').range(a, b),
    ),
  ]);
  if (!data) notFound();
  const e = data as Empleado;
  const sueldos = (sueldosData ?? []) as Gasto[];
  const w = linkWhatsapp(e.telefono);
  return (
    <div className="contenedor max-w-lg pt-4 md:pt-8">
      <Titulo titulo={e.nombre} subtitulo={[e.cargo, e.activo ? `desde el ${fecha(e.ingreso)}` : 'Ya no trabaja'].filter(Boolean).join(' · ')} volver="/vender/empleados" />
      <section className="tarjeta p-4" aria-label="Datos">
        <dl className="grid grid-cols-3 divide-x divide-violeta-100 text-center">
          {[['Sueldo', gs(e.sueldo_gs)], ['Comisión', `${String(e.comision_pct).replace('.', ',')}%`], ['Se le paga', e.dia_pago === 31 ? 'Fin de mes' : `El ${e.dia_pago}`]].map(([t, v]) => (
            <div key={t} className="min-w-0 px-1"><dt className="text-[11.5px] text-carbon-500">{t}</dt><dd className="whitespace-nowrap text-[clamp(12px,3.6vw,16px)] font-extrabold text-tinta">{v}</dd></div>
          ))}
        </dl>
        {e.notas && <p className="mt-3 whitespace-pre-line text-[13px] text-carbon-500">{e.notas}</p>}
        <div className={`mt-3 grid gap-2 ${w ? 'grid-cols-2' : ''}`}>
          <BotonEmpleado empleado={e} />
          {w && <a href={w} target="_blank" rel="noreferrer" className="btn-secundario"><MessageCircle className="h-4 w-4" /> WhatsApp</a>}
        </div>
      </section>

      <section className="mt-5" aria-labelledby="sueldos">
        <h2 id="sueldos" className="mb-2 text-[16px] font-extrabold text-tinta">Sueldos</h2>
        {sueldos.length ? (
          <ul className="tarjeta divide-y divide-violeta-100 px-3.5">
            {sueldos.map((g) => (
              <li key={g.id}><Link href={`/vender/gastos/${g.id}`} className="flex min-h-[52px] items-center gap-3 py-2">
                <b className="min-w-0 flex-1 text-[14px] text-tinta">{nombreMes(g.fecha)}</b>
                <span className="flex flex-col items-end gap-0.5"><b className="text-[14px]">{gs(g.monto_gs)}</b><EstadoGasto g={g} /></span>
                <ChevronRight className="h-4 w-4 shrink-0 text-violeta" aria-hidden />
              </Link></li>
            ))}
          </ul>
        ) : <p className="tarjeta p-4 text-[13px] text-carbon-500">Todavía no hay sueldos. Se arma cuando tenga sueldo fijo o la primera comisión.</p>}
      </section>

      <section className="mt-5" aria-labelledby="ventas">
        <h2 id="ventas" className="mb-2 text-[16px] font-extrabold text-tinta">Ventas de este mes</h2>
        {ventas.length ? (
          <>
            <p className="mb-2 text-[13px] text-carbon-500">Vendió <b className="text-tinta">{gs(ventas.reduce((s, v) => s + v.total_gs, 0))}</b> y le corresponden <b className="text-tinta">{gs(ventas.reduce((s, v) => s + v.comision_empleado_gs, 0))}</b> de comisión.</p>
            <ul className="tarjeta divide-y divide-violeta-100 px-3.5">
              {ventas.slice(0, MOSTRAR).map((v) => (
                <li key={v.id}><Link href={`/vender/caja/venta/${v.id}`} className="flex min-h-[48px] items-center gap-3 text-[14px]">
                  <span className="min-w-0 flex-1"><b className="text-tinta">Venta #{v.numero}</b> <span className="text-[12px] text-carbon-500">{diaMes(hoyDe(v.creado_en))}</span></span>
                  <span className="text-right"><b className="block">{gs(v.total_gs)}</b><span className="block text-[12px] text-carbon-500">comisión {gs(v.comision_empleado_gs)}</span></span>
                </Link></li>
              ))}
            </ul>
            {ventas.length > MOSTRAR && <p className="mt-2 text-[12.5px] text-carbon-500">Se muestran las últimas {MOSTRAR} de {ventas.length}.</p>}
          </>
        ) : <p className="tarjeta p-4 text-[13px] text-carbon-500">Sin ventas asignadas. Al registrar una venta, elegí quién la hizo.</p>}
      </section>
    </div>
  );
}

/** Día en Paraguay de un momento guardado en UTC */
const hoyDe = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Asuncion' }).format(new Date(iso));
