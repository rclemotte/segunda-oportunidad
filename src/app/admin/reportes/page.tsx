import Link from 'next/link';
import { requerirAdmin } from '@/lib/sesion';
import { gs } from '@/lib/format';
import { Aviso } from '@/components/ui/Aviso';
import { Kpi } from '@/components/ui/Kpi';
import { guardarHorasAbandono } from '../actions';

export const dynamic = 'force-dynamic';

const PERIODOS = [
  { id: '7', nombre: 'Últimos 7 días' },
  { id: '30', nombre: 'Últimos 30 días' },
  { id: '90', nombre: 'Últimos 90 días' },
  { id: 'mes', nombre: 'Este mes' },
  { id: 'todo', nombre: 'Desde siempre' },
] as const;

const PROMOS: Record<string, string> = {
  progresivo: 'Varias prendas (Multiplica)',
  monto: 'Por monto de compra',
  individual: 'Descuento propio de la prenda',
  campana: 'Campaña flash o liquidación',
  club: 'Descuento de socios del Club',
  cupon: 'Con cupón',
  puntos: 'Pagado en parte con puntos',
  aporte: 'Con aporte de Pasamanos',
  sin_descuento: 'Sin ningún descuento',
};

type Resumen = Record<
  | 'pedidos' | 'compras' | 'compradores' | 'ventas' | 'bruto' | 'dv' | 'dm' | 'dp' | 'comision' | 'comision_neta' | 'procesamiento'
  | 'margen' | 'cupones' | 'puntos' | 'club' | 'prendas' | 'con_desc' | 'sin_desc' | 'ticket_con' | 'ticket_sin' | 'prendas_con' | 'prendas_sin',
  number
>;
type Promo = { promo: string; pedidos: number; ventas: number; ticket: number; prendas: number; dv: number; dp: number; comision: number; margen: number };
type Carritos = { creados: number; comprados: number; vaciados: number; abandonados: number; activos: number; valor_abandonado: number; contactados?: number; recuperados?: number };
type Reporte = { resumen: Resumen; promos: Promo[]; carritos: Carritos; recurrentes: { total: number; recurrentes: number }; abandono_horas: number;
  club?: { socios: number; whatsapp: number }; puntos?: { ganados: number; usados: number; vigentes: number } };

const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 1000) / 10}%` : '—');
const n = (x: unknown) => Number(x) || 0;
const mil = (x: number) => x.toLocaleString('es-PY').replace(/,/g, '.');

/** Admin → Reportes (spec §16): ¿las promociones suben las ventas y la rentabilidad? */
export default async function Reportes({ searchParams }: { searchParams: { periodo?: string; tab?: string } }) {
  const tab = (['margen', 'promociones', 'club', 'carritos'] as const).find((t) => t === searchParams.tab) ?? 'ventas';
  const { supabase } = await requerirAdmin();
  const periodo = PERIODOS.find((p) => p.id === searchParams.periodo)?.id ?? '30';
  const ahora = new Date();
  const desde = new Date(ahora);
  if (periodo === 'mes') {
    // Primer día del mes en hora de Paraguay (UTC−3)
    const py = new Date(ahora.getTime() - 3 * 3600_000);
    desde.setTime(Date.UTC(py.getUTCFullYear(), py.getUTCMonth(), 1, 3));
  } else if (periodo === 'todo') desde.setTime(Date.UTC(2025, 0, 1));
  else desde.setTime(ahora.getTime() - Number(periodo) * 86400_000);
  const hasta = new Date(ahora.getTime() + 60_000);

  const { data, error } = await supabase.rpc('admin_reporte_promos', { p_desde: desde.toISOString(), p_hasta: hasta.toISOString() });
  if (error) {
    return <Aviso tipo="alerta">No se pudo armar el reporte: falta correr la migración 0035/0036 en Supabase. ({error.message})</Aviso>;
  }
  const r = data as Reporte;
  const s = r.resumen;
  const pedidos = n(s.pedidos);
  const c = r.carritos;
  const cerrados = n(c.comprados) + n(c.vaciados) + n(c.abandonados);
  const promos = [...(r.promos ?? [])].sort((a, b) => Object.keys(PROMOS).indexOf(a.promo) - Object.keys(PROMOS).indexOf(b.promo));

  return (
    <div className="space-y-6">
      <nav className="flex flex-wrap gap-2">
        {PERIODOS.map((p) => (
          <Link key={p.id} href={`/admin/reportes?periodo=${p.id}${tab !== 'ventas' ? `&tab=${tab}` : ''}`} className={`chip ${p.id === periodo ? 'chip-activo' : ''}`}>
            {p.nombre}
          </Link>
        ))}
      </nav>

      {tab === 'ventas' && (
      <section className="space-y-3">
        <h2 className="text-lg font-extrabold text-tinta">Ventas</h2>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Kpi titulo="Volumen de ventas" valor={gs(n(s.ventas))} nota={`${pedidos} pedidos · ${n(s.compras)} compras`} />
          <Kpi titulo="Ticket promedio" valor={pedidos ? gs(Math.round(n(s.ventas) / pedidos)) : '—'} nota="por pedido (tienda), sin envío" />
          <Kpi titulo="Prendas por pedido" valor={pedidos ? (n(s.prendas) / pedidos).toFixed(2).replace('.', ',') : '—'} nota={`${n(s.prendas)} prendas`} />
          <Kpi
            titulo="Compradores recurrentes"
            valor={pct(n(r.recurrentes?.recurrentes), n(r.recurrentes?.total))}
            nota={`${n(r.recurrentes?.recurrentes)} de ${n(r.recurrentes?.total)} compradores tienen 2 compras o más`}
          />
        </div>
      </section>
      )}

      {tab === 'promociones' && (
      <section className="tarjeta space-y-3 p-5">
        <h2 className="text-lg font-extrabold text-tinta">¿Las promociones venden más?</h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[420px] text-sm">
            <thead>
              <tr className="text-left text-[12px] text-carbon-500">
                <th className="py-1 font-semibold"></th>
                <th className="py-1 text-right font-semibold">Pedidos</th>
                <th className="py-1 text-right font-semibold">Ticket promedio</th>
                <th className="py-1 text-right font-semibold">Prendas por pedido</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-carbon/5">
              <tr>
                <td className="py-2 font-bold">Con descuento</td>
                <td className="py-2 text-right">{n(s.con_desc)} <span className="text-carbon-500">({pct(n(s.con_desc), pedidos)})</span></td>
                <td className="py-2 text-right">{gs(n(s.ticket_con))}</td>
                <td className="py-2 text-right">{n(s.prendas_con).toFixed(2).replace('.', ',')}</td>
              </tr>
              <tr>
                <td className="py-2 font-bold">Sin descuento</td>
                <td className="py-2 text-right">{n(s.sin_desc)} <span className="text-carbon-500">({pct(n(s.sin_desc), pedidos)})</span></td>
                <td className="py-2 text-right">{gs(n(s.ticket_sin))}</td>
                <td className="py-2 text-right">{n(s.prendas_sin).toFixed(2).replace('.', ',')}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
      )}

      {tab === 'margen' && (
      <section className="space-y-3">
        <h2 className="text-lg font-extrabold text-tinta">Descuentos, comisiones y margen</h2>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Kpi titulo="Descuentos de vendedores" valor={gs(n(s.dv))} nota={n(s.dm) ? `incluye ${gs(n(s.dm))} por monto de compra` : `${pct(n(s.dv), n(s.bruto))} de lo publicado`} />
          <Kpi titulo="Descuentos de Pasamanos" valor={gs(n(s.dp))} nota={`${pct(n(s.dp), n(s.bruto))} de lo publicado`} />
          <Kpi titulo="Comisión bruta" valor={gs(n(s.comision))} nota={`neta sin IVA ${gs(n(s.comision_neta))}`} />
          <Kpi titulo="Costo de cobro" valor={gs(n(s.procesamiento))} nota="según el % de Promociones" />
          <Kpi titulo="Margen de contribución" valor={gs(n(s.margen))} nota={pedidos ? `${gs(Math.round(n(s.margen) / pedidos))} por pedido` : undefined} />
        </div>
        <p className="text-[12px] text-carbon-500">
          Margen = comisión sin IVA − costo de cobro − aporte de Pasamanos − otros costos por pedido. Solo cuentan los pedidos con el pago aprobado y no cancelados.
        </p>
      </section>
      )}

      {tab === 'promociones' && (
      <section className="tarjeta space-y-3 p-5">
        <h2 className="text-lg font-extrabold text-tinta">Rentabilidad por promoción</h2>
        <p className="text-[12px] text-carbon-500">Un pedido puede usar varias promociones a la vez: aparece en cada una.</p>
        {!promos.length ? (
          <p className="text-sm text-carbon-500">Todavía no hay ventas en este período.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="text-left text-[12px] text-carbon-500">
                  <th className="py-1 font-semibold">Promoción</th>
                  <th className="py-1 text-right font-semibold">Pedidos</th>
                  <th className="py-1 text-right font-semibold">Ventas</th>
                  <th className="py-1 text-right font-semibold">Ticket</th>
                  <th className="py-1 text-right font-semibold">Desc. vendedor</th>
                  <th className="py-1 text-right font-semibold">Desc. Pasamanos</th>
                  <th className="py-1 text-right font-semibold">Comisión</th>
                  <th className="py-1 text-right font-semibold">Margen</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-carbon/5">
                {promos.map((p) => (
                  <tr key={p.promo}>
                    <td className="py-2 font-bold">{PROMOS[p.promo] ?? p.promo}</td>
                    <td className="py-2 text-right">{n(p.pedidos)}</td>
                    <td className="py-2 text-right">{gs(n(p.ventas))}</td>
                    <td className="py-2 text-right">{gs(n(p.ticket))}</td>
                    <td className="py-2 text-right">{gs(n(p.dv))}</td>
                    <td className="py-2 text-right">{gs(n(p.dp))}</td>
                    <td className="py-2 text-right">{gs(n(p.comision))}</td>
                    <td className={`py-2 text-right font-bold ${n(p.margen) < 0 ? 'text-error' : 'text-ok'}`}>{gs(n(p.margen))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      )}

      {tab === 'club' && !r.club && <p className="tarjeta p-5 text-sm text-carbon-500">Todavía no hay datos del Club en este período.</p>}
      {tab === 'club' && r.club && (
        <section className="space-y-3">
          <h2 className="text-lg font-extrabold text-tinta">Club, cupones y puntos</h2>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Kpi titulo="Socios del Club" valor={String(n(r.club.socios))} nota={`${n(r.club.whatsapp)} aceptan avisos por WhatsApp`} />
            <Kpi titulo="Descuento de socios" valor={gs(n(s.club))} nota="lo pagan las tiendas" />
            <Kpi titulo="Descontado con cupones" valor={gs(n(s.cupones))} nota="de tiendas y de Pasamanos" />
            <Kpi
              titulo="Pagado con puntos"
              valor={gs(n(s.puntos))}
              nota={`puntos usados ${mil(n(r.puntos?.usados))} · ganados ${mil(n(r.puntos?.ganados))} · vigentes ${mil(n(r.puntos?.vigentes))}`}
            />
          </div>
        </section>
      )}

      {tab === 'carritos' && (
      <section className="space-y-3">
        <h2 className="text-lg font-extrabold text-tinta">Carritos</h2>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Kpi titulo="Conversión de carritos" valor={pct(n(c.comprados), n(c.creados))} nota={`${n(c.comprados)} comprados de ${n(c.creados)} armados`} />
          <Kpi titulo="Carritos abandonados" valor={String(n(c.abandonados))} nota={`${gs(n(c.valor_abandonado))} en prendas · ${pct(n(c.abandonados), cerrados)}`} />
          <Kpi titulo="Vaciados" valor={String(n(c.vaciados))} nota="el comprador quitó todo" />
          <Kpi titulo="Abiertos ahora" valor={String(n(c.activos))} nota={`con cambios en las últimas ${n(r.abandono_horas)} h`} />
          {c.contactados !== undefined && (
            <Kpi
              titulo="Recuperados por WhatsApp"
              valor={String(n(c.recuperados))}
              nota={`${n(c.contactados)} contactados · ${pct(n(c.recuperados), n(c.contactados))} compraron`}
            />
          )}
        </div>
        <form action={guardarHorasAbandono} className="tarjeta flex flex-wrap items-end gap-3 p-4">
          <label className="block">
            <span className="etiqueta-campo">Un carrito queda abandonado después de</span>
            <div className="relative w-40">
              <input name="horas" className="campo pr-12" inputMode="numeric" defaultValue={String(n(r.abandono_horas))} />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-carbon-500">horas</span>
            </div>
          </label>
          <button className="btn-secundario h-11 px-5">Guardar</button>
          <p className="w-full text-[11px] text-carbon-500">
            Se cuentan los carritos de quienes iniciaron sesión, desde que se corrió la 0035. Sin cambios en ese tiempo y sin comprar = abandonado.
          </p>
        </form>
      </section>
      )}
    </div>
  );
}
