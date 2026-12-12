import Link from 'next/link';
import { ShieldCheck } from 'lucide-react';
import { requerirSocio } from '@/lib/sesion';
import { fecha, gs } from '@/lib/format';
import { TIPOS_INCIDENCIA } from '@/lib/envios';
import { Aviso } from '@/components/ui/Aviso';
import { Kpi } from '@/components/ui/Kpi';
import { BotonAccion } from '../../Boton';
import { borrarReserva } from '../../actions';
import { FormReserva, RegistrarSugerido } from './FormReserva';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Reserva de contingencias' };

type Resumen = {
  saldo: number; aportado: number; usado: number; inicial: number; pct: number; inicial_registrado: boolean; meta: number;
  mes: string; ventas_mes: number; sugerido_mes: number; aportado_mes: number;
  compensaciones: { id: string; numero: number; tipo: string; compensacion_gs: number; resolucion: string | null; resuelto_en: string }[];
  movimientos: { id: string; fecha: string; tipo: string; monto_gs: number; concepto: string; nota: string; incidencia: number | null }[];
};

const TIPO: Record<string, string> = { aporte: 'Aporte', uso: 'Uso', ajuste: 'Ajuste' };

/** Finanzas → Reserva de contingencias (spec §21): solo registro, la plata no se mueve sola. */
export default async function Reserva() {
  const { supabase } = await requerirSocio();
  const { data, error } = await supabase.rpc('reserva_resumen');
  if (error) return <Aviso tipo="alerta">La reserva necesita la migración 0041 en Supabase. ({error.message})</Aviso>;
  const r = data as Resumen;
  const avance = r.meta ? Math.min(100, Math.round((r.saldo / r.meta) * 100)) : 0;
  const faltaMes = Math.max(0, r.sugerido_mes - r.aportado_mes);

  return (
    <div className="space-y-4">
      <Link href="/admin/finanzas" className="text-sm font-bold text-violeta underline">← Finanzas</Link>
      <div className="tarjeta p-5 text-sm text-carbon-500">
        <h2 className="flex items-center gap-2 text-lg font-extrabold text-violeta"><ShieldCheck className="h-5 w-5" /> Reserva de contingencias</h2>
        <p className="mt-1">
          Plata apartada para cubrir paquetes perdidos, dañados o compensaciones sin tocar la caja del día a día. Arranca con {gs(r.inicial)} y se le suma el {r.pct}% de las
          ventas entregadas cada mes. Es solo un registro: la transferencia a la cuenta de la reserva la hacen ustedes.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi titulo="Saldo de la reserva" valor={gs(r.saldo)} nota={`${avance}% de la meta`} />
        <Kpi titulo="Meta" valor={gs(r.meta)} nota={`el mayor entre ${gs(r.inicial)} y el ${r.pct}% de lo vendido`} />
        <Kpi titulo="Aportado" valor={gs(r.aportado)} nota="desde el inicio" />
        <Kpi titulo="Usado" valor={gs(r.usado)} nota="en compensaciones" />
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-lavanda"><div className="h-full rounded-full bg-violeta" style={{ width: `${avance}%` }} /></div>

      <section className="tarjeta space-y-3 p-5 text-sm">
        <h3 className="font-extrabold text-violeta">Para registrar</h3>
        {!r.inicial_registrado && (
          <div className="flex flex-wrap items-center gap-3">
            <p className="flex-1">Fondo inicial de la reserva.</p>
            <RegistrarSugerido tipo="aporte" monto={r.inicial} concepto="Fondo inicial de la reserva" periodo="inicial" texto="Registrar" />
          </div>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <p className="flex-1">
            Aporte de {r.mes.split('-').reverse().join('/')}: {r.pct}% de {gs(r.ventas_mes)} vendidos y entregados = <b>{gs(r.sugerido_mes)}</b>
            {r.aportado_mes > 0 && <> (ya registraste {gs(r.aportado_mes)})</>}.
          </p>
          {faltaMes > 0 && <RegistrarSugerido tipo="aporte" monto={faltaMes} concepto={`Aporte ${r.pct}% ventas ${r.mes}`} periodo={r.mes} texto="Registrar" />}
        </div>
        {r.compensaciones.map((c) => (
          <div key={c.id} className="flex flex-wrap items-center gap-3">
            <p className="flex-1">
              Incidencia #{c.numero} · {TIPOS_INCIDENCIA[c.tipo]?.nombre ?? c.tipo} se resolvió con una compensación de <b>{gs(c.compensacion_gs)}</b>
              {c.resolucion && <span className="text-carbon-500"> · {c.resolucion}</span>}. ¿Sale de la reserva?
            </p>
            <RegistrarSugerido tipo="uso" monto={c.compensacion_gs} concepto={`Compensación incidencia #${c.numero}`} incidencia={c.id} texto="Usar" />
          </div>
        ))}
      </section>

      <section className="tarjeta space-y-3 p-5">
        <h3 className="font-extrabold text-violeta">Registrar a mano</h3>
        <FormReserva />
      </section>

      <section>
        <h3 className="mb-2 font-extrabold text-violeta">Movimientos</h3>
        <ul className="tarjeta divide-y divide-carbon/5 px-4 text-sm">
          {r.movimientos.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3">
              <span className="w-24 text-carbon-500">{fecha(m.fecha)}</span>
              <span className="min-w-0 flex-1">
                <b>{TIPO[m.tipo]}</b> · {m.concepto}
                {m.nota && <span className="text-carbon-500"> · {m.nota}</span>}
              </span>
              <b className={m.monto_gs < 0 ? 'text-error' : 'text-ok'}>{m.monto_gs < 0 ? '−' : '+'}{gs(Math.abs(m.monto_gs))}</b>
              <BotonAccion accion={borrarReserva} args={[m.id]} texto="Borrar" clase="text-[12px] font-bold text-carbon-500 underline" confirmar="¿Borrar este movimiento de la reserva?" />
            </li>
          ))}
          {!r.movimientos.length && <li className="py-3 text-carbon-500">Todavía no hay movimientos.</li>}
        </ul>
      </section>
    </div>
  );
}
