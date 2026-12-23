import Link from 'next/link';
import { requerirAdmin } from '@/lib/sesion';
import { fecha, gs } from '@/lib/format';
import { ESTADOS_ENVIO } from '@/lib/envios';
import { Aviso } from '@/components/ui/Aviso';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { Kpi } from '@/components/ui/Kpi';
import { BotonAccion } from '../../Boton';
import { borrarFactura, estadoFactura } from '../../actions';
import { CargarFactura } from './CargarFactura';

export const dynamic = 'force-dynamic';

type EnvioConc = { id: string; codigo: string; tipo: string; estado: string; retirado_en: string; tarifa_gs: number; costo_gs: number | null; cobrado_gs: number; factura: string | null; compra_numero: number; guia: string | null };
type Dif = {
  no_encontrados?: { codigo: string; monto: number | null }[];
  en_otra_factura?: { codigo: string; factura: string }[];
  montos?: { codigo: string; tarifa: number; facturado: number }[];
  sin_facturar?: { codigo: string; tarifa: number }[];
  suma_lineas?: number;
  diferencia_total?: number;
};
type Factura = { id: string; numero: string; desde: string; hasta: string; monto_gs: number; estado: string; diferencias: Dif; nota: string; pago_referencia: string | null; pagada_en: string | null };

const ESTADO_FAC: Record<string, { nombre: string; tono: 'alerta' | 'ok' | 'violeta' | 'gris' }> = {
  pendiente: { nombre: 'Pendiente', tono: 'gris' },
  con_diferencias: { nombre: 'Con diferencias', tono: 'alerta' },
  conciliada: { nombre: 'Conciliada', tono: 'violeta' },
  pagada: { nombre: 'Pagada', tono: 'ok' },
};

function mesActual() {
  const py = new Date(Date.now() - 3 * 3600_000);
  const y = py.getUTCFullYear();
  const m = py.getUTCMonth();
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  return { desde: iso(new Date(Date.UTC(y, m, 1))), hasta: iso(new Date(Date.UTC(y, m + 1, 0))) };
}

/** Admin → Envíos → Conciliación (spec §20): lo que cobró la transportadora contra lo que la app registró. */
export default async function Conciliacion({ searchParams }: { searchParams: { desde?: string; hasta?: string } }) {
  const { supabase } = await requerirAdmin();
  const def = mesActual();
  const desde = /^\d{4}-\d{2}-\d{2}$/.test(searchParams.desde ?? '') ? searchParams.desde! : def.desde;
  const hasta = /^\d{4}-\d{2}-\d{2}$/.test(searchParams.hasta ?? '') ? searchParams.hasta! : def.hasta;
  const [{ data, error }, { data: facs }] = await Promise.all([
    supabase.rpc('conc_envios', { p_transportadora: 'multienvios', p_desde: desde, p_hasta: hasta }),
    supabase.from('transportadora_facturas').select('*').order('hasta', { ascending: false }).limit(24),
  ]);
  if (error) return <Aviso tipo="alerta">La conciliación necesita la migración 0041 en Supabase. ({error.message})</Aviso>;
  const envios = (data ?? []) as EnvioConc[];
  const facturas = (facs ?? []) as Factura[];
  const cobrado = envios.reduce((s, e) => s + e.cobrado_gs, 0);
  const esperado = envios.reduce((s, e) => s + e.tarifa_gs, 0);
  const facturado = envios.reduce((s, e) => s + (e.costo_gs ?? 0), 0);
  const sinFactura = envios.filter((e) => !e.factura);

  return (
    <div className="space-y-4">
      <div className="tarjeta p-5 text-sm text-carbon-500">
        <h2 className="text-lg font-extrabold text-tinta">Conciliación con la transportadora</h2>
        <p className="mt-1">
          Cargá cada factura de la transportadora (con o sin detalle) y la app la cruza con los envíos que salieron en ese período: avisa si cobran un envío que no existe, uno
          dos veces, un monto distinto al acordado o si falta facturar alguno. Cuando la pagues, marcala pagada con la referencia.
        </p>
      </div>

      <form className="flex flex-wrap items-end gap-2 text-sm">
        <label><span className="etiqueta-campo">Desde</span><input type="date" name="desde" defaultValue={desde} className="campo h-10" /></label>
        <label><span className="etiqueta-campo">Hasta</span><input type="date" name="hasta" defaultValue={hasta} className="campo h-10" /></label>
        <button className="chip h-10">Ver período</button>
      </form>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi titulo="Envíos retirados" valor={String(envios.length)} nota={`${envios.filter((e) => e.tipo === 'devolucion').length} devoluciones`} />
        <Kpi titulo="Cobrado a compradores" valor={gs(cobrado)} nota="envío de las compras" />
        <Kpi titulo="Esperado por tarifa" valor={gs(esperado)} nota="lo que debería facturar" />
        <Kpi titulo="Facturado" valor={gs(facturado)} nota={sinFactura.length ? `${sinFactura.length} envíos todavía sin factura` : 'todo facturado'} />
      </div>

      <section className="tarjeta space-y-3 p-5">
        <h3 className="font-extrabold text-tinta">Cargar factura</h3>
        <CargarFactura desde={desde} hasta={hasta} />
      </section>

      <section className="space-y-3">
        <h3 className="font-extrabold text-tinta">Facturas</h3>
        {!facturas.length && <p className="text-sm text-carbon-500">Todavía no cargaste facturas.</p>}
        {facturas.map((f) => {
          const d = f.diferencias ?? {};
          const n = (x?: unknown[]) => x?.length ?? 0;
          return (
            <article key={f.id} className="tarjeta space-y-2 p-4 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <p className="mr-auto font-extrabold text-violeta">Factura {f.numero} <span className="font-normal text-carbon-500">· {fecha(f.desde)} al {fecha(f.hasta)}</span></p>
                <Etiqueta tono={ESTADO_FAC[f.estado]?.tono ?? 'gris'}>{ESTADO_FAC[f.estado]?.nombre ?? f.estado}</Etiqueta>
                <b>{gs(f.monto_gs)}</b>
              </div>
              {f.estado !== 'pagada' && (d.diferencia_total ?? 0) !== 0 && (
                <p className="text-alerta">La factura dice {gs(f.monto_gs)} y los envíos suman {gs(d.suma_lineas ?? 0)}: diferencia de {gs(d.diferencia_total ?? 0)}.</p>
              )}
              {n(d.no_encontrados) > 0 && <p className="text-error">No existen en Pasamanos: {d.no_encontrados!.map((x) => x.codigo).join(', ')}</p>}
              {n(d.en_otra_factura) > 0 && <p className="text-error">Ya facturados antes: {d.en_otra_factura!.map((x) => `${x.codigo} (fact. ${x.factura})`).join(', ')}</p>}
              {n(d.montos) > 0 && <p className="text-alerta">Monto distinto a la tarifa: {d.montos!.map((x) => `${x.codigo} ${gs(x.facturado)} en vez de ${gs(x.tarifa)}`).join(' · ')}</p>}
              {n(d.sin_facturar) > 0 && <p className="text-carbon-500">Salieron en el período y no están en esta factura: {d.sin_facturar!.map((x) => x.codigo).join(', ')}</p>}
              {f.nota && <p className="text-carbon-500">Nota: {f.nota}</p>}
              {f.estado === 'pagada' && <p className="text-ok">Pagada el {fecha(f.pagada_en)} · ref {f.pago_referencia}</p>}
              {f.estado !== 'pagada' && (
                <div className="flex flex-wrap gap-2">
                  {f.estado === 'con_diferencias' && (
                    <BotonAccion accion={estadoFactura} args={[f.id, 'conciliada']} texto="Aceptar diferencias" clase="chip" confirmar="¿Ya lo hablaste con la transportadora y aceptás la factura así?" />
                  )}
                  <BotonAccion accion={estadoFactura} args={[f.id, 'pagada']} texto="Marcar pagada" pedirTexto={`¿Pagaste ${gs(f.monto_gs)}? Referencia de la transferencia:`} />
                  <BotonAccion accion={borrarFactura} args={[f.id]} texto="Borrar" clase="text-[12px] font-bold text-carbon-500 underline" confirmar="¿Borrar esta factura? Los envíos quedan sin facturar." />
                </div>
              )}
            </article>
          );
        })}
      </section>

      <section>
        <h3 className="mb-2 font-extrabold text-tinta">Envíos del período</h3>
        <div className="tarjeta overflow-x-auto p-2">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="text-left text-[12px] text-carbon-500">
                <th className="p-2 font-semibold">Envío</th>
                <th className="p-2 font-semibold">Retirado</th>
                <th className="p-2 font-semibold">Estado</th>
                <th className="p-2 text-right font-semibold">Cobrado</th>
                <th className="p-2 text-right font-semibold">Tarifa</th>
                <th className="p-2 text-right font-semibold">Facturado</th>
                <th className="p-2 font-semibold">Factura</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-carbon/5">
              {envios.map((e) => (
                <tr key={e.id} className={e.costo_gs != null && e.costo_gs !== e.tarifa_gs ? 'bg-alerta-bg' : ''}>
                  <td className="p-2"><b>{e.codigo}</b>{e.tipo === 'devolucion' && <span className="text-carbon-500"> · devolución</span>} <span className="text-carbon-500">#{e.compra_numero}</span></td>
                  <td className="p-2">{fecha(e.retirado_en)}</td>
                  <td className="p-2">{ESTADOS_ENVIO[e.estado]?.nombre ?? e.estado}</td>
                  <td className="p-2 text-right">{e.cobrado_gs ? gs(e.cobrado_gs) : '—'}</td>
                  <td className="p-2 text-right">{gs(e.tarifa_gs)}</td>
                  <td className="p-2 text-right">{e.costo_gs != null ? gs(e.costo_gs) : '—'}</td>
                  <td className="p-2">{e.factura ?? <span className="text-carbon-500">sin factura</span>}</td>
                </tr>
              ))}
              {!envios.length && (
                <tr><td colSpan={7} className="p-3 text-carbon-500">No salieron envíos en este período.</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-[12px] text-carbon-500"><Link href="/admin/envios/reportes" className="underline">Ver reportes de logística</Link></p>
      </section>
    </div>
  );
}
