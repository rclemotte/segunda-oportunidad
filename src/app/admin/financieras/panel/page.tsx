import Link from 'next/link';
import { AlertTriangle, CreditCard, Landmark, ShieldCheck } from 'lucide-react';
import { requerirAdmin } from '@/lib/sesion';
import { gs } from '@/lib/format';
import { Aviso } from '@/components/ui/Aviso';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { CONCEPTOS_FONDOS, ESTADOS_PAGO, MEDIOS_PAGO } from '@/lib/pagos/estados';
import { estadoPasarelas } from '@/lib/pagos/pasarela';
import { pasarelaTarjeta } from '../actions';

export const dynamic = 'force-dynamic';

type Panel = {
  procesado_gs: number; operaciones: number; contado_gs: number; cuotas_gs: number; reembolsos_gs: number; contracargos_gs: number;
  terceros_gs: number; propios_gs: number; comision_gs: number;
  por_medio: Record<string, number>; por_origen: Record<string, number>; asignado: Record<string, number>;
  por_entidad: { entidad: string; monto_gs: number; operaciones: number }[];
  por_estado: Record<string, { n: number; monto_gs: number }>;
  hoy: Record<string, number>;
  alertas: { tipo: string; pago_id: string; numero: number; monto_gs: number; texto: string }[];
};

const PERIODOS: Record<string, { nombre: string; dias: number }> = {
  hoy: { nombre: 'Hoy', dias: 0 },
  semana: { nombre: '7 días', dias: 7 },
  mes: { nombre: 'Este mes', dias: -1 },
  anio: { nombre: 'Este año', dias: -2 },
};

/** Rango en hora de Paraguay (UTC−3) */
function rango(p: string): { desde: Date; hasta: Date } {
  const ahora = new Date(Date.now() - 3 * 3600e3);
  const y = ahora.getUTCFullYear(), m = ahora.getUTCMonth(), d = ahora.getUTCDate();
  const py = (yy: number, mm: number, dd: number) => new Date(Date.UTC(yy, mm, dd, 3));
  const hasta = new Date(Date.now() + 60e3);
  if (p === 'hoy') return { desde: py(y, m, d), hasta };
  if (p === 'semana') return { desde: py(y, m, d - 6), hasta };
  if (p === 'anio') return { desde: py(y, 0, 1), hasta };
  return { desde: py(y, m, 1), hasta };
}

/** Admin → Entidades financieras → Panel financiero (spec §47) */
export default async function PanelFinanciero({ searchParams }: { searchParams: { p?: string } }) {
  const { supabase } = await requerirAdmin();
  const per = PERIODOS[searchParams.p ?? ''] ? searchParams.p! : 'mes';
  const { desde, hasta } = rango(per);
  const [{ data, error }, { data: aj }] = await Promise.all([
    supabase.rpc('panel_financiero', { p_desde: desde.toISOString(), p_hasta: hasta.toISOString() }),
    supabase.from('ajustes').select('valor').eq('clave', 'fin_pasarela_tarjeta').maybeSingle(),
  ]);
  if (error || !data) return <Aviso tipo="alerta">Falta correr la migración 0057 en Supabase. ({error?.message})</Aviso>;
  const x = data as Panel;
  const tarjetaActiva = Number(aj?.valor ?? 0) === 1;
  const pasarelas = estadoPasarelas(tarjetaActiva);
  const bancard = pasarelas.find((p) => p.codigo === 'bancard')!;
  const asignado = Object.entries(CONCEPTOS_FONDOS).map(([k, v]) => ({ k, ...v, monto: Number(x.asignado?.[k] ?? 0) })).filter((a) => a.monto !== 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {Object.entries(PERIODOS).map(([k, v]) => (
            <Link key={k} href={`/admin/financieras/panel?p=${k}`} className={`chip ${per === k ? 'chip-activo' : ''}`}>{v.nombre}</Link>
          ))}
        </div>
        <Link href="/admin/financieras/cobros" className="btn-secundario h-10 px-4 text-sm">Ver todos los cobros</Link>
      </div>

      {x.alertas.length > 0 && (
        <section className="space-y-2">
          {x.alertas.map((a, i) => (
            <Link key={i} href={`/admin/financieras/cobros/${a.pago_id}`} className="flex items-center gap-2 rounded-2xl bg-error-bg p-3 text-sm text-error">
              <AlertTriangle className="h-4 w-4 shrink-0" /> <b>Cobro #{a.numero}</b> {a.texto} · {gs(a.monto_gs)}
            </Link>
          ))}
        </section>
      )}

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi titulo="Volumen procesado" valor={gs(x.procesado_gs)} detalle={`${x.operaciones} cobros`} fuerte />
        <Kpi titulo="De terceros" valor={gs(x.terceros_gs)} detalle="Vendedores, proveedores, transporte, procesadora, impuestos" />
        <Kpi titulo="De Pasamanos" valor={gs(x.propios_gs)} detalle="Ingreso propio + reserva" fuerte />
        <Kpi titulo="Comisiones" valor={gs(x.comision_gs)} detalle="Antes de descuentos e impuestos" />
        <Kpi titulo="Al contado" valor={gs(x.contado_gs)} />
        <Kpi titulo="En cuotas" valor={gs(x.cuotas_gs)} />
        <Kpi titulo="Reembolsos" valor={gs(x.reembolsos_gs)} tono={x.reembolsos_gs ? 'mal' : undefined} />
        <Kpi titulo="Contracargos" valor={gs(x.contracargos_gs)} tono={x.contracargos_gs ? 'mal' : undefined} />
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="tarjeta space-y-3 p-5">
          <h2 className="font-extrabold text-violeta">Separación de fondos del período</h2>
          {!asignado.length ? (
            <p className="text-sm text-carbon-500">Sin cobros en este período.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {asignado.map((a) => (
                <li key={a.k} className="flex items-center justify-between gap-2">
                  <span>{a.nombre} {a.tercero ? <span className="text-[12px] text-carbon-500">(de terceros)</span> : null}</span>
                  <b className={a.monto < 0 ? 'text-error' : ''}>{gs(a.monto)}</b>
                </li>
              ))}
            </ul>
          )}
          <p className="text-[12px] text-carbon-500">La plata de terceros nunca se cuenta como ingreso de Pasamanos ni se usa para pagar a otro comercio.</p>
        </section>

        <section className="tarjeta space-y-3 p-5">
          <h2 className="font-extrabold text-violeta">Hoy: dónde está la plata</h2>
          <ul className="space-y-2 text-sm">
            <Fila t="Pendiente de acreditación" v={x.hoy.pendiente_acreditacion_gs} />
            <Fila t="Acreditado sin conciliar" v={x.hoy.acreditado_sin_conciliar_gs} />
            <Fila t="Bloqueado por revisión" v={x.hoy.bloqueado_gs} mal />
            <Fila t="Vendedores: retenido hasta la entrega" v={x.hoy.vendedores_retenido_gs} />
            <Fila t="…de eso, entregado y esperando acreditación" v={x.hoy.vendedores_espera_fondos_gs} />
            <Fila t="Vendedores: para liquidar" v={x.hoy.vendedores_disponible_gs} />
            <Fila t="Proveedores: pendiente" v={x.hoy.proveedores_pendiente_gs} />
            <Fila t="Proveedores: a pagar" v={x.hoy.proveedores_a_pagar_gs} />
            <Fila t="Transportadoras: facturas sin pagar" v={x.hoy.transportadoras_pendiente_gs} />
            <Fila t="Reserva de contingencias" v={x.hoy.reserva_gs} />
          </ul>
          <div className="flex flex-wrap gap-2 pt-1 text-sm">
            <Link href="/admin/liquidaciones" className="chip">Liquidaciones a vendedores</Link>
            <Link href="/admin/mayoristas/pagos" className="chip">Pagos a proveedores</Link>
            <Link href="/admin/envios/conciliacion" className="chip">Conciliación de envíos</Link>
          </div>
        </section>

        <section className="tarjeta space-y-3 p-5">
          <h2 className="font-extrabold text-violeta">Por medio, origen y entidad</h2>
          <ul className="space-y-1.5 text-sm">
            {Object.entries(x.por_medio).map(([k, v]) => <Fila key={k} t={MEDIOS_PAGO[k] ?? k} v={v} />)}
            {Object.entries(x.por_origen).map(([k, v]) => <Fila key={k} t={k === 'compra' ? 'Catálogo' : 'Lotes y mayoristas'} v={v} />)}
            {x.por_entidad.map((e) => <Fila key={e.entidad} t={`${e.entidad} (${e.operaciones})`} v={e.monto_gs} />)}
          </ul>
        </section>

        <section className="tarjeta space-y-3 p-5">
          <h2 className="font-extrabold text-violeta">Cobros por estado</h2>
          <div className="flex flex-wrap gap-2">
            {Object.entries(x.por_estado).map(([k, v]) => (
              <Link key={k} href={`/admin/financieras/cobros?estado=${k}`}>
                <Etiqueta tono={ESTADOS_PAGO[k]?.tono ?? 'gris'}>{ESTADOS_PAGO[k]?.nombre ?? k}: {v.n} · {gs(v.monto_gs)}</Etiqueta>
              </Link>
            ))}
            {!Object.keys(x.por_estado).length && <p className="text-sm text-carbon-500">Sin cobros en este período.</p>}
          </div>
        </section>
      </div>

      <section className="tarjeta space-y-3 p-5">
        <h2 className="flex items-center gap-2 font-extrabold text-violeta"><CreditCard className="h-5 w-5" /> Pasarela de pago</h2>
        <ul className="space-y-2 text-sm">
          {pasarelas.map((p) => (
            <li key={p.codigo} className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-2">{p.codigo === 'transferencia' ? <Landmark className="h-4 w-4" /> : <ShieldCheck className="h-4 w-4" />} {p.nombre}</span>
              {p.activa ? <Etiqueta tono="ok">Activa</Etiqueta> : p.configurada ? <Etiqueta tono="alerta">Lista, apagada</Etiqueta> : <Etiqueta tono="gris">Sin convenio ni credenciales</Etiqueta>}
            </li>
          ))}
        </ul>
        <p className="text-[12px] text-carbon-500">
          El cobro con tarjeta está preparado pero apagado. Para encenderlo hace falta el convenio con Bancard y que sus credenciales se carguen como
          variables del servidor en Vercel. Pasamanos nunca guarda números de tarjeta ni códigos de seguridad.
        </p>
        {bancard.configurada && (
          <form action={pasarelaTarjeta}>
            <input type="hidden" name="valor" value={tarjetaActiva ? '0' : '1'} />
            <button className="btn-secundario h-10 px-4 text-sm">{tarjetaActiva ? 'Apagar cobro con tarjeta' : 'Encender cobro con tarjeta'}</button>
          </form>
        )}
      </section>
    </div>
  );
}

function Kpi({ titulo, valor, detalle, fuerte, tono }: { titulo: string; valor: string; detalle?: string; fuerte?: boolean; tono?: 'mal' }) {
  return (
    <div className={`tarjeta p-4 ${fuerte ? 'bg-lavanda/60' : ''}`}>
      <p className="text-[12px] font-bold text-carbon-500">{titulo}</p>
      <p className={`text-xl font-extrabold ${tono === 'mal' ? 'text-error' : 'text-violeta'}`}>{valor}</p>
      {detalle && <p className="text-[12px] text-carbon-500">{detalle}</p>}
    </div>
  );
}

function Fila({ t, v, mal }: { t: string; v: number; mal?: boolean }) {
  return (
    <li className="flex items-center justify-between gap-2">
      <span>{t}</span>
      <b className={mal && v ? 'text-error' : ''}>{gs(v)}</b>
    </li>
  );
}
