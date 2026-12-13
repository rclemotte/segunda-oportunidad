import Link from 'next/link';
import { Download } from 'lucide-react';
import { requerirAdmin } from '@/lib/sesion';
import { gs } from '@/lib/format';
import { nombreTipo } from '@/lib/ads';
import { Kpi } from '@/components/ui/Kpi';
import { Aviso } from '@/components/ui/Aviso';

export const dynamic = 'force-dynamic';

type Reporte = {
  desde: string;
  meses: { mes: string; ingresos_gs: number; pagos: number; reembolsos_gs: number; neto_gs: number }[];
  espacios: { espacio: string; nombre: string; ingresos_gs: number; campanas: number }[];
  tipos: { tipo: string; ingresos_gs: number; anunciantes: number }[];
  top: { anunciante: string; tipo: string; ingresos_gs: number; campanas: number }[];
  ocupacion: { espacio: string; nombre: string; dias_vendidos: number; dias_disponibles: number }[];
  denuncias_pendientes: number;
  solicitudes_abiertas: number;
};

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const nombreMes = (m: string) => `${MESES[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;
const pct = (a: number, b: number) => (b ? Math.min(100, Math.round((a * 100) / b)) : 0);

/** Admin → Ads → Ingresos: lo cobrado por publicidad (pagos acreditados), reembolsos y ocupación de los espacios. */
export default async function IngresosAds() {
  const { supabase } = await requerirAdmin();
  const { data, error } = await supabase.rpc('ads_reporte_ingresos', { p_meses: 12 });
  if (error) return <Aviso tipo="alerta">Falta correr la migración 0067 en Supabase. ({error.message})</Aviso>;
  const r = data as Reporte;
  const actual = r.meses[r.meses.length - 1];
  const anterior = r.meses[r.meses.length - 2];
  const total = r.meses.reduce((s, m) => s + m.neto_gs, 0);
  const max = Math.max(1, ...r.meses.map((m) => m.ingresos_gs));
  const ocupDias = r.ocupacion.reduce((s, o) => s + o.dias_vendidos, 0);
  const ocupDisp = r.ocupacion.reduce((s, o) => s + o.dias_disponibles, 0);

  return (
    <div className="space-y-6">
      {(r.denuncias_pendientes > 0 || r.solicitudes_abiertas > 0) && (
        <div className="flex flex-wrap gap-2 text-sm">
          {r.denuncias_pendientes > 0 && <Link href="/admin/ads/denuncias" className="chip chip-activo">{r.denuncias_pendientes} denuncia(s) por revisar</Link>}
          {r.solicitudes_abiertas > 0 && <Link href="/admin/ads/paquetes" className="chip chip-activo">{r.solicitudes_abiertas} solicitud(es) de paquete</Link>}
        </div>
      )}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi titulo="Cobrado este mes" valor={gs(actual?.ingresos_gs)} nota={`${actual?.pagos ?? 0} pago(s) acreditado(s)`} />
        <Kpi titulo="Mes anterior" valor={gs(anterior?.ingresos_gs)} nota={anterior ? nombreMes(anterior.mes) : ''} />
        <Kpi titulo="Neto 12 meses" valor={gs(total)} nota="Cobrado menos reembolsos pagados" />
        <Kpi titulo="Ocupación de este mes" valor={`${pct(ocupDias, ocupDisp)}%`} nota="Días-anuncio vendidos sobre disponibles" />
      </div>

      <section className="tarjeta space-y-3 p-4">
        <h2 className="font-extrabold text-tinta">Por mes</h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm">
            <thead className="text-left text-[12px] text-carbon-500">
              <tr><th className="py-1">Mes</th><th>Cobrado</th><th className="w-1/3" /><th>Reembolsos</th><th>Neto</th><th /></tr>
            </thead>
            <tbody>
              {r.meses.slice().reverse().map((m) => (
                <tr key={m.mes} className="border-t border-carbon/10">
                  <td className="py-1.5 font-bold">{nombreMes(m.mes)}</td>
                  <td>{gs(m.ingresos_gs)}</td>
                  <td><div className="h-2 rounded-full bg-lila"><div className="h-2 rounded-full bg-violeta" style={{ width: `${pct(m.ingresos_gs, max)}%` }} /></div></td>
                  <td className={m.reembolsos_gs ? 'text-error' : 'text-carbon-500'}>{m.reembolsos_gs ? `−${gs(m.reembolsos_gs)}` : '—'}</td>
                  <td className="font-bold">{gs(m.neto_gs)}</td>
                  <td className="text-right">
                    {m.pagos > 0 || m.reembolsos_gs > 0 ? (
                      <a href={`/admin/ads/ingresos/csv?mes=${m.mes}`} className="inline-flex items-center gap-1 text-[12px] font-bold text-violeta underline"><Download className="h-3.5 w-3.5" /> CSV</a>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-[12px] text-carbon-500">Los recibos RA- no son factura. El CSV de cada mes es para el contador (recibos acreditados y reembolsos pagados).</p>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="tarjeta space-y-2 p-4 text-sm">
          <h2 className="font-extrabold text-tinta">Por espacio (12 meses)</h2>
          {r.espacios.length === 0 && <p className="text-carbon-500">Sin ingresos todavía.</p>}
          {r.espacios.map((e) => (
            <div key={e.espacio} className="flex justify-between gap-2 border-t border-carbon/10 pt-1.5">
              <span>{e.nombre} <span className="text-carbon-500">· {e.campanas} campaña(s)</span></span><b>{gs(e.ingresos_gs)}</b>
            </div>
          ))}
        </section>
        <section className="tarjeta space-y-2 p-4 text-sm">
          <h2 className="font-extrabold text-tinta">Por tipo de anunciante</h2>
          {r.tipos.length === 0 && <p className="text-carbon-500">Sin ingresos todavía.</p>}
          {r.tipos.map((t) => (
            <div key={t.tipo} className="flex justify-between gap-2 border-t border-carbon/10 pt-1.5">
              <span>{nombreTipo(t.tipo)} <span className="text-carbon-500">· {t.anunciantes}</span></span><b>{gs(t.ingresos_gs)}</b>
            </div>
          ))}
        </section>
        <section className="tarjeta space-y-2 p-4 text-sm">
          <h2 className="font-extrabold text-tinta">Principales anunciantes</h2>
          {r.top.length === 0 && <p className="text-carbon-500">Sin ingresos todavía.</p>}
          {r.top.map((t, i) => (
            <div key={i} className="flex justify-between gap-2 border-t border-carbon/10 pt-1.5">
              <span>{i + 1}. {t.anunciante} <span className="text-carbon-500">· {nombreTipo(t.tipo)}</span></span><b>{gs(t.ingresos_gs)}</b>
            </div>
          ))}
        </section>
        <section className="tarjeta space-y-2 p-4 text-sm">
          <h2 className="font-extrabold text-tinta">Ocupación de este mes</h2>
          {r.ocupacion.map((o) => (
            <div key={o.espacio} className="space-y-1 border-t border-carbon/10 pt-1.5">
              <div className="flex justify-between gap-2"><span>{o.nombre}</span><b>{pct(o.dias_vendidos, o.dias_disponibles)}%</b></div>
              <div className="h-2 rounded-full bg-lila"><div className="h-2 rounded-full bg-violeta" style={{ width: `${pct(o.dias_vendidos, o.dias_disponibles)}%` }} /></div>
            </div>
          ))}
          <p className="text-[12px] text-carbon-500">Solo espacios activos. Un exclusivo ocupa todo el cupo del día.</p>
        </section>
      </div>
    </div>
  );
}
