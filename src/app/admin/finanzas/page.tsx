import Link from 'next/link';
import { Download, FileText, Wallet } from 'lucide-react';
import { requerirSocio } from '@/lib/sesion';
import { fecha, gs } from '@/lib/format';
import { CAJA, PERIODOS_FINANZAS, gastosMensuales, hoyAsuncion, nombreCategoria, rangoPeriodo, resumenPorPersona, type Movimiento } from '@/lib/finanzas';
import { todasLasFilas } from '@/lib/ventas';
import { Aviso } from '@/components/ui/Aviso';
import { Kpi } from '@/components/ui/Kpi';
import { Vacio } from '@/components/ui/Vacio';
import { BotonAccion } from '../Boton';
import { FormMovimiento } from './FormMovimiento';
import { borrarMovimiento, repetirMovimiento } from './actions';

export const metadata = { title: 'Finanzas' };

type Params = { periodo?: string; editar?: string; guardado?: string };

export default async function Finanzas({ searchParams }: { searchParams: Params }) {
  const { supabase, user } = await requerirSocio();
  const { periodo, desde, hasta } = rangoPeriodo(searchParams.periodo);
  const hoy = hoyAsuncion();

  const [{ data: sociosData }, todos] = await Promise.all([
    supabase.from('socios').select('nombre').order('creado_en'),
    todasLasFilas<Movimiento>((a, b) => supabase.from('finanzas_movimientos').select('*').order('fecha', { ascending: false }).order('creado_en', { ascending: false }).range(a, b)),
  ]);
  const socios = (sociosData ?? []).map((s) => s.nombre as string);
  const enRango = (f: string) => (!desde || f >= desde) && (!hasta || f < hasta);
  const movs = todos.filter((m) => enRango(m.fecha));

  const ingresos = movs.filter((m) => m.tipo === 'ingreso').reduce((s, m) => s + m.monto_gs, 0);
  const egresos = movs.filter((m) => m.tipo === 'egreso').reduce((s, m) => s + m.monto_gs, 0);

  // Lo que la app ya sabe que entró (no hace falta cargarlo a mano): comisiones de pedidos
  // entregados y suscripciones aprobadas en el período.
  const desdeIso = desde ? `${desde}T00:00:00-03:00` : null;
  const hastaIso = hasta ? `${hasta}T00:00:00-03:00` : null;
  let qPed = supabase.from('pedidos').select('comision_gs').eq('estado', 'entregado');
  let qSus = supabase.from('pagos_suscripcion').select('monto_gs').eq('estado', 'aprobado');
  if (desdeIso) { qPed = qPed.gte('creado_en', desdeIso); qSus = qSus.gte('validado_en', desdeIso); }
  if (hastaIso) { qPed = qPed.lt('creado_en', hastaIso); qSus = qSus.lt('validado_en', hastaIso); }
  const [{ data: peds }, { data: sus }] = await Promise.all([qPed.limit(5000), qSus.limit(5000)]);
  const comisiones = (peds ?? []).reduce((s, p) => s + (p.comision_gs ?? 0), 0);
  const suscripciones = (sus ?? []).reduce((s, p) => s + (p.monto_gs ?? 0), 0);

  // Aportes desde el inicio (no dependen del período)
  const porPersona = resumenPorPersona(todos, [...socios, CAJA]);
  const sociosResumen = porPersona.filter((p) => p.persona !== CAJA);

  const mensuales = gastosMensuales(todos, hoy);

  const editar = searchParams.editar ? todos.find((m) => m.id === searchParams.editar) ?? null : null;
  const ultimoCambio = todos.find((m) => m.cambio_gs)?.cambio_gs ?? 6300;

  const comprobantes = new Map<string, string>();
  await Promise.all(
    movs.filter((m) => m.comprobante_path).map(async (m) => {
      const { data } = await supabase.storage.from('comprobantes').createSignedUrl(m.comprobante_path!, 600);
      if (data?.signedUrl) comprobantes.set(m.id, data.signedUrl);
    }),
  );

  const nombrePeriodo = PERIODOS_FINANZAS.find((p) => p.valor === periodo)!.nombre.toLowerCase();

  return (
    <div className="space-y-5">
      <Aviso tipo="protegido">Esta sección la ven solo los socios. Cargá cada gasto o ingreso del negocio con quién lo pagó.</Aviso>
      {searchParams.guardado && <Aviso tipo="ok">Movimiento guardado.</Aviso>}

      <div className="flex flex-wrap items-center gap-2 text-sm">
        {PERIODOS_FINANZAS.map((p) => (
          <Link key={p.valor} href={`/admin/finanzas?periodo=${p.valor}`} className={`chip ${periodo === p.valor ? 'chip-activo' : ''}`}>
            {p.nombre}
          </Link>
        ))}
        <a href={`/admin/finanzas/csv?periodo=${periodo}`} className="chip ml-auto gap-1"><Download className="h-4 w-4" /> Descargar Excel (CSV)</a>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi titulo="Egresos cargados" valor={gs(egresos)} nota={`${movs.filter((m) => m.tipo === 'egreso').length} movimientos · ${nombrePeriodo}`} />
        <Kpi titulo="Ingresos cargados" valor={gs(ingresos)} nota={nombrePeriodo} />
        <Kpi titulo="Resultado" valor={gs(ingresos - egresos)} nota={ingresos - egresos < 0 ? 'por ahora se invierte más de lo que entra' : 'ingresos menos egresos'} />
        <Kpi titulo="Entró por la app" valor={gs(comisiones + suscripciones)} nota={`comisiones ${gs(comisiones)} · planes ${gs(suscripciones)}`} />
      </div>

      {mensuales.lista.length > 0 && (
        <section className="tarjeta p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg font-extrabold text-violeta">Gastos fijos por mes</h2>
            <p className="text-xl font-extrabold text-violeta">{gs(mensuales.totalMes)}</p>
          </div>
          <ul className="mt-2 divide-y divide-carbon/5 text-sm">
            {mensuales.lista.map(({ ultimo: m, esteMes }) => (
              <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>
                  <b>{m.concepto.replace(/\s*\(mes \d+\)\s*$/, '')}</b>{' '}
                  <span className="text-carbon-500">· {gs(m.monto_gs)}{m.monto_usd ? ` (USD ${m.monto_usd})` : ''} · paga {m.persona === CAJA ? 'la caja' : m.persona}</span>
                </span>
                {esteMes ? (
                  <span className="text-[12px] font-bold text-ok">Cargado este mes</span>
                ) : (
                  <BotonAccion accion={repetirMovimiento} args={[m.id, hoy]} texto="Falta este mes · cargar" clase="chip border-alerta text-alerta" confirmar={`¿Cargar "${m.concepto}" de este mes con fecha de hoy y el mismo monto? Después lo podés editar.`} />
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="tarjeta p-5">
        <h2 className="mb-3 text-lg font-extrabold text-violeta">Cuánto puso cada socio</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {sociosResumen.map((p) => (
            <div key={p.persona} className="rounded-2xl bg-lavanda/50 p-4">
              <p className="font-bold text-violeta">{p.persona}</p>
              <p className="text-2xl font-extrabold text-violeta">{gs(p.puso)}</p>
              <p className="text-[12px] text-carbon-500">
                pagado de su bolsillo desde el inicio{p.cobro ? ` · cobró ${gs(p.cobro)} para el negocio` : ''}
              </p>
            </div>
          ))}
        </div>
        {sociosResumen.length === 2 && (() => {
          const [a, b] = sociosResumen;
          const dif = Math.abs((a.puso - a.cobro) - (b.puso - b.cobro));
          if (!dif) return <p className="mt-3 text-sm text-carbon-500">Los dos pusieron lo mismo.</p>;
          const mas = a.puso - a.cobro > b.puso - b.cobro ? a : b;
          const menos = mas === a ? b : a;
          return (
            <p className="mt-3 text-sm text-carbon-500">
              {mas.persona} puso {gs(dif)} más. Para quedar parejos en efectivo, {menos.persona} tendría que poner {gs(dif / 2)}.
            </p>
          );
        })()}
      </section>

      <div className="grid gap-5 lg:grid-cols-[380px_1fr]">
        <FormMovimiento key={editar?.id ?? 'nuevo'} usuarioId={user.id} socios={socios} hoy={hoy} inicial={editar} cambioSugerido={Number(ultimoCambio)} />

        <section>
          <h2 className="mb-3 text-lg font-extrabold text-violeta">Movimientos</h2>
          {!movs.length ? (
            <Vacio icono={Wallet} titulo="No hay movimientos en este período" texto="Cargá el primero con el formulario." />
          ) : (
            <ul className="space-y-2">
              {movs.map((m) => (
                <li key={m.id} className="tarjeta p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-bold">{m.concepto}</p>
                      <p className="text-[12px] text-carbon-500">
                        {fecha(`${m.fecha}T12:00:00-03:00`)} · {nombreCategoria(m.categoria)} · {m.tipo === 'egreso' ? 'pagó' : 'cobró'} {m.persona === CAJA ? 'la caja de Pasamanos' : m.persona}
                        {m.monto_usd ? ` · USD ${m.monto_usd} a ${gs(m.cambio_gs)}` : ''}
                        {m.frecuencia === 'mensual' ? ' · todos los meses' : ''}
                      </p>
                      {m.nota && <p className="mt-1 text-[12px] text-carbon-500">{m.nota}</p>}
                    </div>
                    <p className={`shrink-0 text-right font-extrabold ${m.tipo === 'egreso' ? 'text-error' : 'text-ok'}`}>
                      {m.tipo === 'egreso' ? '−' : '+'} {gs(m.monto_gs)}
                    </p>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-[12px]">
                    {comprobantes.get(m.id) && (
                      <a href={comprobantes.get(m.id)} target="_blank" rel="noreferrer" className="chip gap-1"><FileText className="h-3.5 w-3.5" /> Comprobante</a>
                    )}
                    <Link href={`/admin/finanzas?periodo=${periodo}&editar=${m.id}`} className="chip">Editar</Link>
                    <BotonAccion accion={repetirMovimiento} args={[m.id, hoy]} texto="Repetir hoy" clase="chip" confirmar={`¿Cargar "${m.concepto}" otra vez con fecha de hoy?`} />
                    <BotonAccion accion={borrarMovimiento} args={[m.id]} texto="Borrar" clase="chip text-error" confirmar={`¿Borrar "${m.concepto}"? No se puede deshacer.`} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
