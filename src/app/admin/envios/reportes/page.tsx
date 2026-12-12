import Link from 'next/link';
import { requerirAdmin } from '@/lib/sesion';
import { gs } from '@/lib/format';
import { TIPOS_INCIDENCIA } from '@/lib/envios';
import { Aviso } from '@/components/ui/Aviso';
import { Kpi } from '@/components/ui/Kpi';

export const dynamic = 'force-dynamic';

const PERIODOS = [
  { id: '7', nombre: 'Últimos 7 días' },
  { id: '30', nombre: 'Últimos 30 días' },
  { id: '90', nombre: 'Últimos 90 días' },
  { id: 'mes', nombre: 'Este mes' },
  { id: 'todo', nombre: 'Desde siempre' },
] as const;

type Reporte = {
  total: number; ida: number; devoluciones: number; entregados: number; en_curso: number; cancelados: number; fallidas: number;
  horas_retiro: number | null; dias_entrega: number | null; a_tiempo: number; con_tiempos: number; retiros_tarde: number;
  cobrado: number; costo: number; costo_facturado: number;
  modalidad: Record<string, number>;
  departamentos: { nombre: string; envios: number; entregados: number }[];
  incidencias: { tipo: string; total: number; abiertas: number; compensado: number }[];
};

const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '—');
const num = (x: number | null) => (x == null ? '—' : String(x).replace('.', ','));

/** Admin → Envíos → Reportes (spec §22): cómo anda la logística. */
export default async function ReportesLogistica({ searchParams }: { searchParams: { periodo?: string } }) {
  const { supabase } = await requerirAdmin();
  const periodo = PERIODOS.find((p) => p.id === searchParams.periodo)?.id ?? '30';
  const ahora = new Date();
  const desde = new Date(ahora);
  if (periodo === 'mes') {
    const py = new Date(ahora.getTime() - 3 * 3600_000);
    desde.setTime(Date.UTC(py.getUTCFullYear(), py.getUTCMonth(), 1, 3));
  } else if (periodo === 'todo') desde.setTime(Date.UTC(2025, 0, 1));
  else desde.setTime(ahora.getTime() - Number(periodo) * 86400_000);

  const { data, error } = await supabase.rpc('reporte_logistica', { p_desde: desde.toISOString(), p_hasta: new Date(ahora.getTime() + 60_000).toISOString() });
  if (error) return <Aviso tipo="alerta">El reporte necesita la migración 0041 en Supabase. ({error.message})</Aviso>;
  const r = data as Reporte;
  const totalInc = r.incidencias.reduce((s, i) => s + i.total, 0);
  const margen = r.cobrado - r.costo;

  return (
    <div className="space-y-5">
      <nav className="flex flex-wrap gap-2">
        {PERIODOS.map((p) => (
          <Link key={p.id} href={`/admin/envios/reportes?periodo=${p.id}`} className={`chip ${p.id === periodo ? 'chip-activo' : ''}`}>
            {p.nombre}
          </Link>
        ))}
      </nav>

      <section className="space-y-3">
        <h2 className="text-lg font-extrabold text-violeta">Volumen</h2>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Kpi titulo="Envíos" valor={String(r.ida)} nota={`a domicilio ${r.modalidad.domicilio ?? 0} · sucursal ${r.modalidad.sucursal ?? 0}`} />
          <Kpi titulo="Entregados" valor={String(r.entregados)} nota={`${pct(r.entregados, r.ida)} de los envíos`} />
          <Kpi titulo="En curso" valor={String(r.en_curso)} nota={`${r.cancelados} cancelados`} />
          <Kpi titulo="Devoluciones" valor={String(r.devoluciones)} nota={`${pct(r.devoluciones, r.ida)} de los envíos`} />
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-extrabold text-violeta">Tiempos y cumplimiento</h2>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Kpi titulo="Del paquete listo al retiro" valor={r.horas_retiro == null ? '—' : `${num(r.horas_retiro)} h`} nota="promedio" />
          <Kpi titulo="Del retiro a la entrega" valor={r.dias_entrega == null ? '—' : `${num(r.dias_entrega)} días`} nota="promedio" />
          <Kpi titulo="Entregados en 48 h" valor={pct(r.a_tiempo, r.con_tiempos)} nota={`${r.a_tiempo} de ${r.con_tiempos} desde el retiro`} />
          <Kpi titulo="Retiros fuera de fecha" valor={String(r.retiros_tarde)} nota={`${r.fallidas} entregas fallidas`} />
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-extrabold text-violeta">Plata del envío</h2>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Kpi titulo="Cobrado a compradores" valor={gs(r.cobrado)} />
          <Kpi titulo="Costo transportadora" valor={gs(r.costo)} nota={`${gs(r.costo_facturado)} ya facturado`} />
          <Kpi titulo="Diferencia" valor={`${margen < 0 ? "−" : ""}${gs(Math.abs(margen))}`} nota={margen < 0 ? 'Pasamanos pone plata en los envíos' : 'a favor de Pasamanos'} />
          <Kpi titulo="Incidencias" valor={String(totalInc)} nota={`${pct(totalInc, r.total)} de los envíos · ${gs(r.incidencias.reduce((s, i) => s + i.compensado, 0))} compensado`} />
        </div>
        <p className="text-[12px] text-carbon-500"><Link href="/admin/envios/conciliacion" className="underline">Conciliar facturas de Multienvíos</Link></p>
      </section>

      <div className="grid gap-4 md:grid-cols-2">
        <section className="tarjeta p-5 text-sm">
          <h3 className="mb-2 font-extrabold text-violeta">Destinos con más envíos</h3>
          <table className="w-full">
            <thead><tr className="text-left text-[12px] text-carbon-500"><th className="py-1 font-semibold">Departamento</th><th className="py-1 text-right font-semibold">Envíos</th><th className="py-1 text-right font-semibold">Entregados</th></tr></thead>
            <tbody className="divide-y divide-carbon/5">
              {r.departamentos.map((d) => (
                <tr key={d.nombre}><td className="py-2">{d.nombre}</td><td className="py-2 text-right">{d.envios}</td><td className="py-2 text-right">{pct(d.entregados, d.envios)}</td></tr>
              ))}
              {!r.departamentos.length && <tr><td colSpan={3} className="py-2 text-carbon-500">Sin envíos en el período.</td></tr>}
            </tbody>
          </table>
        </section>
        <section className="tarjeta p-5 text-sm">
          <h3 className="mb-2 font-extrabold text-violeta">Incidencias por tipo</h3>
          <table className="w-full">
            <thead><tr className="text-left text-[12px] text-carbon-500"><th className="py-1 font-semibold">Tipo</th><th className="py-1 text-right font-semibold">Total</th><th className="py-1 text-right font-semibold">Abiertas</th><th className="py-1 text-right font-semibold">Compensado</th></tr></thead>
            <tbody className="divide-y divide-carbon/5">
              {r.incidencias.map((i) => (
                <tr key={i.tipo}><td className="py-2">{TIPOS_INCIDENCIA[i.tipo]?.nombre ?? i.tipo}</td><td className="py-2 text-right">{i.total}</td><td className="py-2 text-right">{i.abiertas}</td><td className="py-2 text-right">{gs(i.compensado)}</td></tr>
              ))}
              {!r.incidencias.length && <tr><td colSpan={4} className="py-2 text-carbon-500">Sin incidencias en el período.</td></tr>}
            </tbody>
          </table>
        </section>
      </div>
    </div>
  );
}
