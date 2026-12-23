import Link from 'next/link';
import { rucDudoso } from '@/lib/ruc';
import { requerirAdmin } from '@/lib/sesion';
import { gs, fecha } from '@/lib/format';
import { NOMBRE_ESTADO_CLUB, estadoBeneficio, textoBeneficio, type BeneficioClub, type EstadoClub } from '@/lib/club';
import { nombreCategoria } from '@/lib/catalogo';
import { Aviso } from '@/components/ui/Aviso';
import { Kpi } from '@/components/ui/Kpi';
import { BotonAccion } from '../Boton';
import { accionBeneficioClub, accionTiendaClub, alertaClub, guardarParametrosPm, interruptorPuntosClub, resolverSolicitudClub } from '../actions';
import { CampanasReferido, type CampanaReferido } from '@/components/club/CampanasReferido';
import { campos, valoresPm } from '../promociones/campos';

export const dynamic = 'force-dynamic';

type Solicitud = {
  id: string; vendedor_id: string; estado: string; ruc: string; razon_social: string; mensaje: string; acepta_condiciones: boolean;
  requisitos: Record<string, unknown>; motivo: string; creado_en: string; revisado_en: string | null; vendedores: { alias: string; slug: string } | null;
};
type Beneficio = BeneficioClub & { vendedor_id: string; vendedores: { alias: string } | null };
type Tienda = { perfil_id: string; alias: string; slug: string; club_estado: string; club_estado_en: string | null; club_motivo: string; club_destacada: boolean; plan: string; plan_vence_en: string | null };

const n = (x: unknown) => Number(x) || 0;
const mil = (x: unknown) => n(x).toLocaleString('es-PY').replace(/,/g, '.');
type Alerta = { id: string; tipo: string; detalle: Record<string, unknown> | null; creado_en: string; perfiles: { nombre: string; email: string | null } | null };
type Referido = { id: string; estado: string; motivo: string; puntos_total: number; creado_en: string; invitador: { nombre: string } | null; invitado: { nombre: string } | null };
/** public.admin_puntos_resumen() (0046) */
type PuntosResumen = {
  emitidos: number; pendientes: number; disponibles: number; usados: number; vencidos: number; anulados: number;
  activo: boolean; canje_global: boolean;
  tiendas: { vendedor_id: string; alias: string; emitidos: number; sin_usar: number; usados_aqui: number }[];
};

/** Admin → Club (0043): solicitudes de tiendas, beneficios para aprobar, Tiendas Club y números */
const TABS = ['resumen', 'solicitudes', 'beneficios', 'tiendas', 'puntos', 'invitaciones', 'abusos'] as const;

export default async function ClubAdmin({ searchParams }: { searchParams: { tab?: string } }) {
  const tab = TABS.find((t) => t === searchParams.tab) ?? 'resumen';
  const { supabase } = await requerirAdmin();
  const [{ data: resumen, error }, { data: solicitudes }, { data: beneficios }, { data: tiendas }, { data: puntos }] = await Promise.all([
    supabase.rpc('admin_club_resumen'),
    supabase.from('club_solicitudes').select('*, vendedores(alias, slug)').order('creado_en', { ascending: false }).limit(60),
    supabase.from('club_beneficios').select('*, vendedores(alias)').order('creado_en', { ascending: false }).limit(300),
    supabase.from('vendedores').select('perfil_id, alias, slug, club_estado, club_estado_en, club_motivo, club_destacada, plan, plan_vence_en').neq('club_estado', 'no_adherido').order('alias').limit(500),
    supabase.rpc('admin_puntos_resumen'),
  ]);
  const pt = puntos as PuntosResumen | null;
  // Tanda 5 (0047): alertas de fraude, campañas de referidos y últimas invitaciones
  const [{ data: alertas }, { data: campRef }, { data: refs }] = await Promise.all([
    supabase.from('club_alertas').select('*, perfiles(nombre, email)').eq('estado', 'abierta').order('creado_en', { ascending: false }).limit(50),
    supabase.rpc('club_referido_campanas'),
    supabase
      .from('referidos')
      .select('id, estado, motivo, puntos_total, creado_en, invitador:perfiles!referidos_invitador_id_fkey(nombre), invitado:perfiles!referidos_invitado_id_fkey(nombre)')
      .order('creado_en', { ascending: false })
      .limit(20),
  ]);
  // Puntos de Pasamanos (0036, los paga Pasamanos): sus parámetros se editan en Club → Puntos
  const { data: ajustesPm } = tab === 'puntos' ? await supabase.from('ajustes').select('clave, valor').like('clave', 'pm_%') : { data: null };
  const { num, encendido } = campos(valoresPm(ajustesPm as { clave: string; valor: number }[] | null));
  if (error) return <Aviso tipo="alerta">Falta correr la migración 0043 en Supabase. ({error.message})</Aviso>;

  const r = (resumen ?? {}) as Record<string, number>;
  const ranking = ((resumen as { ranking_tiendas?: unknown } | null)?.ranking_tiendas ?? []) as {
    vendedor_id: string;
    alias: string;
    slug: string | null;
    ventas: number;
    ventas_club: number;
    pedidos_club: number;
    beneficios_gs: number;
  }[];
  const sol = (solicitudes ?? []) as Solicitud[];
  const pendientes = sol.filter((s) => s.estado === 'pendiente');
  const resueltas = sol.filter((s) => s.estado !== 'pendiente').slice(0, 15);
  const ben = (beneficios ?? []) as Beneficio[];
  const benPendientes = ben.filter((b) => b.estado === 'pendiente');
  const ahora = Date.now();
  const corriendo = ben.filter((b) => estadoBeneficio(b, ahora).texto === 'Corriendo');
  const porVencer = corriendo.filter((b) => b.hasta && new Date(b.hasta).getTime() - ahora < 7 * 86400_000);
  const tiendasClub = ((tiendas ?? []) as Tienda[]).filter((t) => ['aprobada', 'suspendida'].includes(t.club_estado));
  const beneficiosDe = (id: string) => corriendo.filter((b) => b.vendedor_id === id).length;
  const proVigente = (t: Tienda) => t.plan === 'pro' && !!t.plan_vence_en && new Date(t.plan_vence_en).getTime() > ahora;

  return (
    <div className="space-y-6">
      {tab === 'resumen' && (
        <>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi titulo="Socios del Club" valor={String(n(r.socios))} nota={`${n(r.socios_mes)} nuevos este mes`} />
        <Kpi titulo="Tiendas Club" valor={String(n(r.tiendas_aprobadas))} nota={`${n(r.tiendas_activas)} con beneficio corriendo · ${n(r.tiendas_vencidas)} con plan vencido`} />
        <Kpi titulo="Ventas con Club" valor={gs(n(r.ventas_club_gs))} nota={`${n(r.pedidos_club)} pedidos`} />
        <Kpi titulo="Descuentos y envíos Club" valor={gs(n(r.descuento_club_gs) + n(r.envio_club_gs))} nota={`${gs(n(r.envio_club_gs))} en envíos · todo lo pagan las tiendas, Pasamanos Gs. 0`} />
      </div>

      {/* KPIs del Club (0045): últimos 30 días, salvo frecuencia (90) y ahorro (siempre) */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi titulo="Socios que compraron (30 días)" valor={String(n(r.socios_compradores_30))} nota={`de ${n(r.socios)} socios`} />
        <Kpi
          titulo="Ticket socio vs. no socio"
          valor={gs(n(r.ticket_socio_30))}
          nota={`no socio ${gs(n(r.ticket_no_socio_30))}${n(r.ticket_no_socio_30) ? ` · ${n(r.ticket_socio_30) >= n(r.ticket_no_socio_30) ? '+' : ''}${Math.round((n(r.ticket_socio_30) / n(r.ticket_no_socio_30) - 1) * 100)}%` : ''}`}
        />
        <Kpi titulo="Compras por socio (90 días)" valor={n(r.frecuencia_socio_90).toLocaleString('es-PY')} nota={`no socio ${n(r.frecuencia_no_socio_90).toLocaleString('es-PY')}`} />
        <Kpi
          titulo="Ventas con Club (30 días)"
          valor={n(r.ventas_30) ? `${Math.round((n(r.ventas_club_30) / n(r.ventas_30)) * 100)}%` : '0%'}
          nota={`${gs(n(r.ventas_club_30))} de ${gs(n(r.ventas_30))} · a socios ${gs(n(r.ventas_socios_30))}`}
        />
      </div>
      <p className="-mt-3 text-[12px] text-carbon-500">Ahorro total que se llevaron los compradores con todos los descuentos y beneficios: <b className="text-ok">{gs(n(r.ahorro_compradores_gs))}</b></p>
        </>
      )}

      {/* Puntos Club (0046): cashback que dan las tiendas; Pasamanos guarda el respaldo hasta que se usan */}
      {tab === 'puntos' && pt && (
        <section className="tarjeta space-y-4 p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-extrabold text-tinta">Puntos Club</h2>
              <p className="text-[12px] text-carbon-500">1 punto = Gs. 1. Los da cada tienda como cashback y se descuentan de lo que cobra: Pasamanos guarda ese dinero hasta que el socio los usa.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <BotonAccion
                accion={interruptorPuntosClub}
                args={['club_pts_activo', pt.activo ? 'no' : 'si']}
                texto={pt.activo ? 'Apagar puntos' : 'Encender puntos'}
                clase="btn-secundario h-10 px-4 text-sm"
                confirmar={pt.activo ? '¿Apagar los puntos? No se ganan ni se usan hasta que los vuelvas a encender.' : '¿Encender los puntos Club?'}
              />
              <BotonAccion
                accion={interruptorPuntosClub}
                args={['club_pts_canje_global', pt.canje_global ? 'no' : 'si']}
                texto={pt.canje_global ? 'Canje solo en la tienda que los dio' : 'Abrir canje a todas las tiendas'}
                clase="btn-secundario h-10 px-4 text-sm"
                confirmar={
                  pt.canje_global
                    ? '¿Volver a que los puntos se usen solo en la tienda que los dio?'
                    : '¿Abrir el canje a todas las tiendas? Hacelo solo con el OK del contador: Pasamanos le paga a la tienda donde se usan.'
                }
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Kpi titulo="Puntos dados" valor={mil(pt.emitidos)} nota={`${mil(pt.anulados)} anulados por cancelaciones o devoluciones`} />
            <Kpi titulo="Respaldo guardado" valor={gs(n(pt.pendientes) + n(pt.disponibles))} nota={`${gs(n(pt.pendientes))} pendientes · ${gs(n(pt.disponibles))} disponibles`} />
            <Kpi titulo="Puntos usados" valor={gs(n(pt.usados))} nota="descontados en compras" />
            <Kpi titulo="Vencidos" valor={gs(n(pt.vencidos))} nota="sin usar a los 180 días" />
          </div>
          <p className="text-[12px] font-semibold text-carbon-500">
            Estado: {pt.activo ? 'encendidos' : 'apagados'} · canje {pt.canje_global ? 'en cualquier tienda' : 'solo en la tienda que los dio'}
          </p>
          {pt.tiendas.length > 0 && (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[11px] uppercase text-carbon-500">
                  <th className="py-1 font-semibold">Tienda</th>
                  <th className="py-1 text-right font-semibold">Dados</th>
                  <th className="py-1 text-right font-semibold">Sin usar</th>
                  <th className="py-1 text-right font-semibold">Usados ahí</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-carbon/5">
                {pt.tiendas.map((t) => (
                  <tr key={t.vendedor_id}>
                    <td className="py-1.5 font-bold text-violeta">{t.alias}</td>
                    <td className="py-1.5 text-right">{mil(t.emitidos)}</td>
                    <td className="py-1.5 text-right">{mil(t.sin_usar)}</td>
                    <td className="py-1.5 text-right">{mil(t.usados_aqui)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}

      {tab === 'puntos' && (
        <form action={guardarParametrosPm} className="tarjeta space-y-4 p-5">
          <h2 className="text-lg font-extrabold text-tinta">Puntos de Pasamanos</h2>
          <p className="text-sm text-carbon-500">
            Aparte de los Puntos Club de las tiendas: el comprador gana puntos cuando recibe su pedido y los usa como descuento en la próxima compra. Los paga
            Pasamanos: pasan por el motor de rentabilidad, no se suman a otro descuento de Pasamanos y se cortan cuando se agota su presupuesto.
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            {encendido('pm_pts_activo', 'Puntos', 'Apagado: no se ganan ni se usan')}
            {num('pm_pts_presupuesto_mensual_gs', 'Presupuesto mensual para canjes', '0 = no se pueden usar puntos', 'Gs.')}
            {num('pm_pts_por_mil', 'Puntos por cada Gs. 1.000', 'pagados en prendas, sin envío', 'pts')}
            {num('pm_pts_valor_gs', 'Valor de un punto', 'en guaraníes', 'Gs.')}
            {num('pm_pts_vence_meses', 'Vencen a los', 'desde que se ganan', 'meses')}
            {num('pm_pts_tope_pct', 'Máximo a pagar con puntos', '% de la compra', '%')}
          </div>
          <button className="btn-primario w-full">Guardar</button>
        </form>
      )}

      {tab === 'abusos' && !(alertas ?? []).length && <p className="tarjeta p-5 text-sm text-carbon-500">No hay posibles abusos para revisar.</p>}
      {tab === 'abusos' && (alertas ?? []).length > 0 && (
        <section className="tarjeta space-y-3 border-2 border-error/30 p-5">
          <h2 className="text-lg font-extrabold text-error">Para revisar: posibles abusos ({(alertas ?? []).length})</h2>
          <ul className="divide-y divide-carbon/5 text-sm">
            {(alertas as Alerta[]).map((a) => (
              <li key={a.id} className="flex flex-wrap items-center gap-3 py-2.5">
                <span className="min-w-0 flex-1">
                  <b className="text-violeta">{a.perfiles?.nombre || a.perfiles?.email || 'Usuario'}</b>
                  <span className="block text-[12px] text-carbon-500">
                    {a.tipo === 'cancelaciones'
                      ? `Canceló ${n(a.detalle?.cancelados)} pedidos en poco tiempo: sus puntos quedaron bloqueados.`
                      : `Invitación rechazada: ${String(a.detalle?.motivo ?? '')}.`}{' '}
                    {fecha(a.creado_en)}
                  </span>
                </span>
                {a.tipo === 'cancelaciones' ? (
                  <>
                    <BotonAccion accion={alertaClub} args={[a.id, 'liberar']} texto="Liberar puntos" confirmar="¿Liberar los puntos de esta persona?" />
                    <BotonAccion accion={alertaClub} args={[a.id, 'anular']} texto="Anular puntos" clase="btn-secundario h-10 px-4 text-sm" confirmar="¿Anular los puntos bloqueados? No se puede deshacer." />
                  </>
                ) : (
                  <BotonAccion accion={alertaClub} args={[a.id, 'vista']} texto="Visto" clase="btn-secundario h-10 px-4 text-sm" />
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {tab === 'invitaciones' && campRef && <CampanasReferido campanas={campRef as CampanaReferido[]} admin />}
      {tab === 'invitaciones' && (refs ?? []).length > 0 && (
        <section className="tarjeta p-5">
          <h2 className="mb-2 font-extrabold text-tinta">Últimas invitaciones</h2>
          <ul className="divide-y divide-carbon/5 text-sm">
            {(refs as unknown as Referido[]).map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-3 py-2">
                <span>
                  <b>{r.invitador?.nombre || 'Socia'}</b> invitó a <b>{r.invitado?.nombre || 'una amiga'}</b>
                  <span className="block text-[12px] text-carbon-500">
                    {fecha(r.creado_en)}
                    {r.motivo ? ` · ${r.motivo}` : ''}
                  </span>
                </span>
                <span className={`shrink-0 text-[12px] font-bold ${r.estado === 'premiado' ? 'text-ok' : r.estado === 'rechazado' ? 'text-error' : 'text-carbon-500'}`}>
                  {r.estado === 'premiado' ? `Premiada · ${mil(r.puntos_total)} pts` : r.estado === 'rechazado' ? 'Sin premio' : 'Esperando su compra'}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {tab === 'resumen' && ranking.length > 0 && (
        <section className="tarjeta p-5">
          <h2 className="mb-3 text-lg font-extrabold text-tinta">Tiendas Club que más venden con el Club (30 días)</h2>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-[11px] uppercase text-carbon-500">
                <th className="py-1 font-semibold">Tienda</th>
                <th className="py-1 text-right font-semibold">Ventas con Club</th>
                <th className="hidden py-1 text-right font-semibold sm:table-cell">Pedidos</th>
                <th className="hidden py-1 text-right font-semibold sm:table-cell">Ventas totales</th>
                <th className="py-1 text-right font-semibold">Beneficios dados</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-carbon/5">
              {ranking.map((t) => (
                <tr key={t.vendedor_id}>
                  <td className="py-1.5">
                    <Link href={`/tienda/${t.slug ?? t.vendedor_id}`} target="_blank" className="font-bold text-violeta hover:underline">
                      {t.alias}
                    </Link>
                  </td>
                  <td className="py-1.5 text-right font-bold">{gs(n(t.ventas_club))}</td>
                  <td className="hidden py-1.5 text-right sm:table-cell">{n(t.pedidos_club)}</td>
                  <td className="hidden py-1.5 text-right sm:table-cell">{gs(n(t.ventas))}</td>
                  <td className="py-1.5 text-right text-carbon-500">{gs(n(t.beneficios_gs))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {tab === 'solicitudes' && (
        <>
      <section className="tarjeta p-5">
        <h2 className="mb-3 text-lg font-extrabold text-tinta">Solicitudes pendientes ({pendientes.length})</h2>
        {!pendientes.length && <p className="text-sm text-carbon-500">No hay solicitudes para revisar.</p>}
        <ul className="divide-y divide-carbon/5">
          {pendientes.map((s) => {
            const q = s.requisitos as { plan_profesional?: boolean; identidad?: boolean; prendas_activas?: number; ventas_entregadas?: number; reclamos_abiertos?: number; fundadora?: boolean };
            return (
              <li key={s.id} className="flex flex-col gap-3 py-3 md:flex-row md:items-start">
                <div className="min-w-0 flex-1 text-sm">
                  <p className="font-extrabold text-violeta">
                    <Link href={`/tienda/${s.vendedores?.slug ?? s.vendedor_id}`} target="_blank" className="hover:underline">
                      {s.vendedores?.alias ?? 'Tienda'}
                    </Link>{' '}
                    <span className="font-normal text-carbon-500">· {fecha(s.creado_en)}</span>
                  </p>
                  <p>
                    {s.ruc && !s.ruc.includes('-') ? 'Cédula' : 'RUC'} <b>{s.ruc || 'sin cargar'}</b>{rucDudoso(s.ruc) && <span className="font-bold text-alerta"> (dígito verificador no coincide)</span>} · {s.razon_social || 'sin razón social'} · {s.acepta_condiciones ? 'aceptó las condiciones' : 'todavía no aceptó las condiciones'}
                  </p>
                  <p className="text-[12px] text-carbon-500">
                    {q.plan_profesional ? (q.fundadora ? 'Profesional (Fundadora)' : 'Profesional') : 'Sin Profesional'} · {q.identidad ? 'identidad verificada' : 'identidad sin verificar'} ·{' '}
                    {n(q.prendas_activas)} productos · {n(q.ventas_entregadas)} ventas entregadas · {n(q.reclamos_abiertos)} reclamos abiertos
                  </p>
                  {s.mensaje && <p className="mt-1 rounded-xl bg-fondo px-3 py-2 text-[13px]">“{s.mensaje}”</p>}
                </div>
                <div className="flex shrink-0 gap-2">
                  <BotonAccion accion={resolverSolicitudClub} args={[s.id, 'si']} texto="Aprobar" confirmar={`¿Aprobar a ${s.vendedores?.alias ?? 'esta tienda'} como Tienda Club?`} />
                  <BotonAccion accion={resolverSolicitudClub} args={[s.id, 'no']} texto="Rechazar" clase="btn-secundario h-10 px-4 text-sm" pedirTexto="Motivo para la tienda (lo ve en su panel y por email):" />
                </div>
              </li>
            );
          })}
        </ul>
      </section>

        </>
      )}
      {tab === 'beneficios' && (
        <>
      <section className="tarjeta p-5">
        <h2 className="mb-1 text-lg font-extrabold text-tinta">Beneficios para aprobar ({benPendientes.length})</h2>
        <p className="mb-3 text-[12px] text-carbon-500">Pasan por acá los que superan el 40% (o un monto fijo mayor al 40% de la compra mínima). El resto sale solo.</p>
        {!benPendientes.length && <p className="text-sm text-carbon-500">Nada para aprobar.</p>}
        <ul className="divide-y divide-carbon/5">
          {benPendientes.map((b) => (
            <li key={b.id} className="flex flex-col gap-3 py-3 md:flex-row md:items-center">
              <div className="min-w-0 flex-1 text-sm">
                <p className="font-extrabold text-violeta">
                  {b.vendedores?.alias} · {b.nombre}
                </p>
                <p>
                  <b>{textoBeneficio(b)}</b> · {alcance(b)}
                  {b.tope_gs ? ` · tope ${gs(b.tope_gs)}` : ''}
                  {b.presupuesto_gs ? ` · presupuesto ${gs(b.presupuesto_gs)}` : ''}
                </p>
              </div>
              <div className="flex shrink-0 gap-2">
                <BotonAccion accion={accionBeneficioClub} args={[b.id, 'aprobar']} texto="Aprobar" confirmar={`¿Aprobar "${b.nombre}"?`} />
                <BotonAccion accion={accionBeneficioClub} args={[b.id, 'rechazar']} texto="Rechazar" clase="btn-secundario h-10 px-4 text-sm" pedirTexto="Motivo para la tienda:" />
              </div>
            </li>
          ))}
        </ul>
      </section>

        </>
      )}
      {tab === 'tiendas' && (
        <>
      <section className="tarjeta p-5">
        <h2 className="mb-1 text-lg font-extrabold text-tinta">Tiendas Club ({tiendasClub.length})</h2>
        <p className="mb-3 text-[12px] text-carbon-500">“Destacar” la pone primera en la página del Club y en la portada.</p>
        {!tiendasClub.length && <p className="text-sm text-carbon-500">Todavía no hay Tiendas Club.</p>}
        <ul className="divide-y divide-carbon/5">
          {tiendasClub.map((t) => {
            const estado: EstadoClub = t.club_estado === 'suspendida' ? 'suspendida' : !proVigente(t) ? 'vencida' : beneficiosDe(t.perfil_id) ? 'activa' : 'aprobada';
            return (
              <li key={t.perfil_id} className="flex flex-col gap-3 py-3 md:flex-row md:items-center">
                <div className="min-w-0 flex-1 text-sm">
                  <p className="font-extrabold text-violeta">
                    <Link href={`/tienda/${t.slug}`} target="_blank" className="hover:underline">
                      {t.alias}
                    </Link>
                    {t.club_destacada && <span className="ml-2 rounded-full bg-lila px-2 py-0.5 text-[11px] font-bold text-violeta">Destacada</span>}
                  </p>
                  <p className="text-[12px] text-carbon-500">
                    {NOMBRE_ESTADO_CLUB[estado]} · {beneficiosDe(t.perfil_id)} beneficios corriendo
                    {t.club_estado_en ? ` · desde ${fecha(t.club_estado_en)}` : ''}
                    {t.club_motivo ? ` · ${t.club_motivo}` : ''}
                  </p>
                </div>
                <div className="flex shrink-0 flex-wrap gap-2">
                  {t.club_estado === 'aprobada' && (
                    <>
                      <BotonAccion accion={accionTiendaClub} args={[t.perfil_id, t.club_destacada ? 'no_destacar' : 'destacar']} texto={t.club_destacada ? 'Quitar destacado' : 'Destacar'} clase="btn-secundario h-10 px-4 text-sm" />
                      <BotonAccion accion={accionTiendaClub} args={[t.perfil_id, 'suspender']} texto="Suspender" clase="btn-secundario h-10 px-4 text-sm" pedirTexto="Motivo de la suspensión (lo ve la tienda):" />
                    </>
                  )}
                  {t.club_estado === 'suspendida' && <BotonAccion accion={accionTiendaClub} args={[t.perfil_id, 'reactivar']} texto="Reactivar" confirmar="¿Volver a activar esta Tienda Club?" />}
                </div>
              </li>
            );
          })}
        </ul>
      </section>

        </>
      )}
      {tab === 'beneficios' && (
        <>
      <section className="tarjeta p-5">
        <h2 className="mb-1 text-lg font-extrabold text-tinta">Beneficios corriendo ({corriendo.length})</h2>
        {porVencer.length > 0 && <p className="mb-2 text-[12px] font-bold text-alerta">{porVencer.length} terminan en los próximos 7 días.</p>}
        {!corriendo.length && <p className="text-sm text-carbon-500">Ninguno por ahora.</p>}
        <ul className="divide-y divide-carbon/5">
          {corriendo.map((b) => (
            <li key={b.id} className="flex items-center gap-3 py-2.5 text-sm">
              <span className="min-w-0 flex-1">
                <b className="text-violeta">{b.vendedores?.alias}</b> · {b.nombre} · <b>{textoBeneficio(b)}</b>
                <span className="block text-[12px] text-carbon-500">
                  {alcance(b)}
                  {b.hasta ? ` · hasta el ${fecha(b.hasta)}` : ''}
                </span>
              </span>
              <BotonAccion accion={accionBeneficioClub} args={[b.id, 'pausar']} texto="Pausar" clase="btn-secundario h-9 px-3 text-[13px]" pedirTexto="Motivo para la tienda:" />
            </li>
          ))}
        </ul>
      </section>

        </>
      )}
      {tab === 'solicitudes' && resueltas.length > 0 && (
        <section className="tarjeta p-5">
          <h2 className="mb-3 font-extrabold text-tinta">Solicitudes resueltas</h2>
          <ul className="divide-y divide-carbon/5 text-sm">
            {resueltas.map((s) => (
              <li key={s.id} className="py-2">
                <b>{s.vendedores?.alias}</b> · {s.estado === 'aprobada' ? 'Aprobada' : 'Rechazada'} {s.revisado_en ? `el ${fecha(s.revisado_en)}` : ''}
                {s.motivo ? <span className="text-carbon-500"> · {s.motivo}</span> : null}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function alcance(b: BeneficioClub) {
  if (b.tipo.startsWith('envio')) {
    const donde = [b.departamentos?.join(', '), b.ciudades?.join(', ')].filter(Boolean).join(' · ');
    return `${b.metodos?.length ? b.metodos.map(nombreEntrega).join(', ') : 'todas las entregas con tarifa fija'}${donde ? ` · ${donde}` : ''}`;
  }
  if (b.tipo === 'anticipado') return b.prendas?.length ? `${b.prendas.length} productos elegidos` : b.categorias?.length ? `nuevos de ${b.categorias.map(nombreCategoria).join(', ')}` : 'todo lo nuevo de la tienda';
  return b.prendas?.length ? `${b.prendas.length} productos` : b.categorias?.length ? b.categorias.map(nombreCategoria).join(', ') : 'toda la tienda';
}

function nombreEntrega(codigo: string) {
  return codigo === 'multienvios_domicilio' ? 'Transportadora a domicilio' : codigo === 'multienvios_sucursal' ? 'Transportadora · retiro en sucursal' : codigo.replace(/_/g, ' ');
}
