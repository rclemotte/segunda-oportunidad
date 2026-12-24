import Link from 'next/link';
import { ChevronRight, Users } from 'lucide-react';
import { sesionCompras } from '@/lib/compras';
import { CAMPOS_EMPLEADO, CAMPOS_GASTO, debeGasto, nombreMes, PESTANAS_FINANZAS, type Empleado, type Gasto } from '@/lib/gastos';
import { gs } from '@/lib/format';
import { hoyPy } from '@/lib/ventaLocal';
import { Aviso } from '@/components/ui/Aviso';
import { Pestanas } from '@/components/ui/Pestanas';
import { Titulo } from '@/components/ui/Titulo';
import { Vacio } from '@/components/ui/Vacio';
import { SinPlan } from '@/components/vendedor/SinPlan';
import { EstadoGasto } from '../gastos/ListaGastos';
import { BotonEmpleado } from './FormEmpleado';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Empleados y sueldos' };

export default async function Empleados() {
  const { supabase, user, incluido } = await sesionCompras('/vender/empleados');
  if (!incluido) return <SinPlan titulo="Empleados" texto="Cargá a tu equipo con su sueldo y su comisión por venta: el sueldo de cada mes se arma solo." />;
  const mes = hoyPy().slice(0, 7);
  const [{ data, error }, { data: sueldosData }] = await Promise.all([
    supabase.from('empleados_tienda').select(CAMPOS_EMPLEADO).eq('vendedor_id', user.id).order('activo', { ascending: false }).order('nombre'),
    supabase.from('gastos_tienda').select(CAMPOS_GASTO).eq('vendedor_id', user.id).not('empleado_id', 'is', null).eq('fecha', `${mes}-01`).is('anulado_en', null),
  ]);
  const empleados = (data ?? []) as Empleado[];
  const sueldos = new Map(((sueldosData ?? []) as Gasto[]).map((g) => [g.empleado_id, g]));
  const delMes = Array.from(sueldos.values());

  return (
    <div className="contenedor max-w-lg pt-4 md:pt-8">
      <Titulo titulo="Empleados y sueldos" volver="/vender" />
      <Pestanas etiqueta="Secciones de finanzas" activa="empleados" pestanas={PESTANAS_FINANZAS} />
      {error && <div className="mb-3"><Aviso tipo="alerta">No pudimos cargar tus empleados. Probá de nuevo en unos minutos.</Aviso></div>}
      {delMes.length > 0 && (
        <section className="tarjeta mb-3 p-3.5" aria-label="Sueldos del mes">
          <p className="text-center text-[12.5px] font-semibold text-carbon-500">Sueldos de {nombreMes(mes).toLowerCase()}</p>
          <dl className="mt-2 grid grid-cols-3 divide-x divide-violeta-100 text-center">
            {[['Total', delMes.reduce((s, g) => s + g.monto_gs, 0)], ['Pagado', delMes.reduce((s, g) => s + g.pagado_gs, 0)], ['Falta', delMes.reduce((s, g) => s + debeGasto(g), 0)]].map(([t, v]) => (
              <div key={t} className="min-w-0 px-1"><dt className="text-[11.5px] text-carbon-500">{t}</dt><dd className="whitespace-nowrap text-[clamp(11.5px,3.5vw,16px)] font-extrabold text-tinta">{gs(Number(v))}</dd></div>
            ))}
          </dl>
        </section>
      )}
      <BotonEmpleado />
      <div className="mt-4">
        {empleados.length ? (
          <ul className="tarjeta divide-y divide-violeta-100 px-3.5">
            {empleados.map((e) => {
              const g = sueldos.get(e.id);
              return (
                <li key={e.id}>
                  <Link href={`/vender/empleados/${e.id}`} className={`flex items-center gap-3 py-3 ${e.activo ? '' : 'opacity-50'}`}>
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-lila font-extrabold uppercase text-violeta" aria-hidden>{e.nombre.trim().charAt(0)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 text-[14px] font-bold leading-tight text-tinta">{e.nombre}</span>
                      <span className="block truncate text-[12px] text-carbon-500">{[e.activo ? e.cargo : 'Ya no trabaja', Number(e.comision_pct) ? `${String(e.comision_pct).replace('.', ',')}% por venta` : ''].filter(Boolean).join(' · ') || 'Sin puesto'}</span>
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-0.5">{g ? <><b className="text-[14px] text-tinta">{gs(g.monto_gs)}</b><EstadoGasto g={g} /></> : e.activo && <span className="text-[12px] text-carbon-500">{e.sueldo_gs ? gs(e.sueldo_gs) : 'Solo comisión'}</span>}</span>
                    <ChevronRight className="h-4 w-4 shrink-0 text-violeta" aria-hidden />
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <Vacio icono={Users} titulo="Todavía no cargaste empleados" texto="El sueldo de cada mes se arma solo, con las comisiones de lo que vendió cada uno. Un adelanto se carga como pago parcial." />
        )}
      </div>
    </div>
  );
}
