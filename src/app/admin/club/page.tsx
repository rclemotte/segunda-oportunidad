import Link from 'next/link';
import { requerirAdmin } from '@/lib/sesion';
import { gs, fecha } from '@/lib/format';
import { NOMBRE_ESTADO_CLUB, estadoBeneficio, textoBeneficio, type BeneficioClub, type EstadoClub } from '@/lib/club';
import { nombreCategoria } from '@/lib/catalogo';
import { Aviso } from '@/components/ui/Aviso';
import { Kpi } from '@/components/ui/Kpi';
import { BotonAccion } from '../Boton';
import { accionBeneficioClub, accionTiendaClub, resolverSolicitudClub } from '../actions';

export const dynamic = 'force-dynamic';

type Solicitud = {
  id: string; vendedor_id: string; estado: string; ruc: string; razon_social: string; mensaje: string; acepta_condiciones: boolean;
  requisitos: Record<string, unknown>; motivo: string; creado_en: string; revisado_en: string | null; vendedores: { alias: string; slug: string } | null;
};
type Beneficio = BeneficioClub & { vendedor_id: string; vendedores: { alias: string } | null };
type Tienda = { perfil_id: string; alias: string; slug: string; club_estado: string; club_estado_en: string | null; club_motivo: string; club_destacada: boolean; plan: string; plan_vence_en: string | null };

const n = (x: unknown) => Number(x) || 0;

/** Admin → Club (0043): solicitudes de tiendas, beneficios para aprobar, Tiendas Club y números */
export default async function ClubAdmin() {
  const { supabase } = await requerirAdmin();
  const [{ data: resumen, error }, { data: solicitudes }, { data: beneficios }, { data: tiendas }] = await Promise.all([
    supabase.rpc('admin_club_resumen'),
    supabase.from('club_solicitudes').select('*, vendedores(alias, slug)').order('creado_en', { ascending: false }).limit(60),
    supabase.from('club_beneficios').select('*, vendedores(alias)').order('creado_en', { ascending: false }).limit(300),
    supabase.from('vendedores').select('perfil_id, alias, slug, club_estado, club_estado_en, club_motivo, club_destacada, plan, plan_vence_en').neq('club_estado', 'no_adherido').order('alias').limit(500),
  ]);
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

      {ranking.length > 0 && (
        <section className="tarjeta p-5">
          <h2 className="mb-3 text-lg font-extrabold text-violeta">Tiendas Club que más venden con el Club (30 días)</h2>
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

      <section className="tarjeta p-5">
        <h2 className="mb-3 text-lg font-extrabold text-violeta">Solicitudes pendientes ({pendientes.length})</h2>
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
                    RUC <b>{s.ruc || 'sin cargar'}</b> · {s.razon_social || 'sin razón social'} · {s.acepta_condiciones ? 'aceptó las condiciones' : 'todavía no aceptó las condiciones'}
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

      <section className="tarjeta p-5">
        <h2 className="mb-1 text-lg font-extrabold text-violeta">Beneficios para aprobar ({benPendientes.length})</h2>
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

      <section className="tarjeta p-5">
        <h2 className="mb-1 text-lg font-extrabold text-violeta">Tiendas Club ({tiendasClub.length})</h2>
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
                    {t.club_destacada && <span className="ml-2 rounded-full bg-lima px-2 py-0.5 text-[11px] font-bold text-violeta">Destacada</span>}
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

      <section className="tarjeta p-5">
        <h2 className="mb-1 text-lg font-extrabold text-violeta">Beneficios corriendo ({corriendo.length})</h2>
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

      {resueltas.length > 0 && (
        <section className="tarjeta p-5">
          <h2 className="mb-3 font-extrabold text-violeta">Solicitudes resueltas</h2>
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
  return codigo === 'multienvios_domicilio' ? 'Multienvíos a domicilio' : codigo === 'multienvios_sucursal' ? 'Multienvíos a sucursal' : codigo.replace(/_/g, ' ');
}
