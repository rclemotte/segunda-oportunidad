import Link from 'next/link';
import { Download, Search, Store } from 'lucide-react';
import { requerirAdmin } from '@/lib/sesion';
import { fecha, gs } from '@/lib/format';
import { PERIODOS, periodoDesde } from '@/lib/ventas';
import { ORDENES, ordenar, vendedoresConMetricas } from '@/lib/ventasDatos';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { Kpi } from '@/components/ui/Kpi';
import { Vacio } from '@/components/ui/Vacio';

type Params = { periodo?: string; orden?: string; q?: string; con?: string };

const PLAN = { tienda: 'Tienda', premium: 'Premium' } as const;

export default async function VentasPorVendedor({ searchParams }: { searchParams: Params }) {
  const { supabase } = await requerirAdmin();
  const { periodo, desde } = periodoDesde(searchParams.periodo);
  const todas = await vendedoresConMetricas(supabase, desde);

  const q = (searchParams.q ?? '').trim().toLowerCase();
  const soloConVentas = searchParams.con === '1';
  const filtradas = todas.filter(
    (f) => (!q || f.alias.toLowerCase().includes(q) || f.ciudad.toLowerCase().includes(q)) && (!soloConVentas || f.m.ventas > 0),
  );
  const { orden, filas } = ordenar(filtradas, searchParams.orden);

  // Totales de la plataforma en el período
  const t = todas.reduce(
    (a, f) => ({
      ventas: a.ventas + f.m.ventas,
      prendas: a.prendas + f.m.prendasVendidas,
      monto: a.monto + f.m.montoGs,
      comision: a.comision + f.m.comisionGs,
      activas: a.activas + f.m.activas,
      conVentas: a.conVentas + (f.m.ventas > 0 ? 1 : 0),
      aPagar: a.aPagar + f.m.disponibleGs,
    }),
    { ventas: 0, prendas: 0, monto: 0, comision: 0, activas: 0, conVentas: 0, aPagar: 0 },
  );

  const link = (cambios: Partial<Params>) => {
    const p = new URLSearchParams();
    const todo = { periodo, orden, q: searchParams.q, con: searchParams.con, ...cambios };
    Object.entries(todo).forEach(([k, v]) => v && p.set(k, v));
    return `/admin/ventas?${p.toString()}`;
  };
  const nombrePeriodo = PERIODOS.find((p) => p.valor === periodo)!.nombre;
  const csv = `/admin/ventas/csv?periodo=${periodo}`;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {PERIODOS.map((p) => (
          <Link key={p.valor} href={link({ periodo: p.valor })} className={`chip ${periodo === p.valor ? 'chip-activo' : ''}`}>
            {p.nombre}
          </Link>
        ))}
        <a href={csv} className="chip ml-auto gap-1"><Download className="h-4 w-4" /> Descargar Excel (CSV)</a>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi titulo="Vendido" valor={gs(t.monto)} nota={`${t.ventas} ventas · ${t.prendas} prendas`} />
        <Kpi titulo="Comisión Pasamanos" valor={gs(t.comision)} nota={t.ventas ? `ticket promedio ${gs(t.monto / t.ventas)}` : undefined} />
        <Kpi titulo="Vendedores que vendieron" valor={`${t.conVentas} de ${todas.length}`} nota={`en ${nombrePeriodo.toLowerCase()}`} />
        <Kpi titulo="Publicaciones activas" valor={String(t.activas)} nota={`hoy · saldo a liquidar ${gs(t.aPagar)}`} />
      </div>

      <form action="/admin/ventas" className="flex flex-wrap items-center gap-2 text-sm">
        <input type="hidden" name="periodo" value={periodo} />
        <input type="hidden" name="orden" value={orden} />
        <label className="relative flex-1 min-w-[200px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-carbon-500" />
          <input name="q" defaultValue={searchParams.q} placeholder="Buscar vendedor o ciudad" className="campo h-10 pl-9 text-sm" />
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" name="con" value="1" defaultChecked={soloConVentas} /> Solo con ventas
        </label>
        <button className="btn-secundario h-10 px-4">Filtrar</button>
      </form>

      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-carbon-500">Ordenar por:</span>
        {(Object.keys(ORDENES) as (keyof typeof ORDENES)[]).map((k) => (
          <Link key={k} href={link({ orden: k })} className={`chip ${orden === k ? 'chip-activo' : ''}`}>{ORDENES[k].nombre}</Link>
        ))}
      </div>

      {!filas.length ? (
        <Vacio icono={Store} titulo="No hay vendedores con ese filtro" />
      ) : (
        <div className="tarjeta overflow-x-auto">
          <table className="w-full min-w-[900px] text-sm">
            <thead className="text-left text-[12px] text-carbon-500">
              <tr className="border-b border-carbon/10">
                <th className="p-3">#</th>
                <th className="p-3">Vendedor</th>
                <th className="p-3 text-right">Ventas</th>
                <th className="p-3 text-right">Vendido</th>
                <th className="p-3 text-right">Comisión</th>
                <th className="p-3 text-right">Ticket prom.</th>
                <th className="p-3 text-right">Activas hoy</th>
                <th className="p-3 text-right">Saldo</th>
                <th className="p-3">Última venta</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-carbon/5">
              {filas.map((f, i) => (
                <tr key={f.perfil_id} className="hover:bg-fondo">
                  <td className="p-3 text-carbon-500">{i + 1}</td>
                  <td className="p-3">
                    <Link href={`/admin/ventas/${f.perfil_id}?periodo=${periodo}`} className="font-extrabold text-violeta underline-offset-2 hover:underline">{f.alias}</Link>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[12px] text-carbon-500">
                      {f.ciudad}
                      {f.plan !== 'ninguno' && <Etiqueta tono="lima">{PLAN[f.plan]}</Etiqueta>}
                      {f.estado_kyc !== 'aprobado' && <Etiqueta tono={f.estado_kyc === 'rechazado' ? 'error' : 'alerta'}>{f.estado_kyc}</Etiqueta>}
                    </div>
                  </td>
                  <td className="p-3 text-right">
                    <b>{f.m.ventas}</b>
                    <div className="text-[11px] text-carbon-500">{f.m.prendasVendidas} prendas{f.m.cancelados ? ` · ${f.m.cancelados} canc.` : ''}</div>
                  </td>
                  <td className="p-3 text-right font-bold">{gs(f.m.montoGs)}</td>
                  <td className="p-3 text-right">{gs(f.m.comisionGs)}</td>
                  <td className="p-3 text-right">{f.m.ventas ? gs(f.m.ticketGs) : '—'}</td>
                  <td className="p-3 text-right">
                    {f.m.activas}
                    {f.m.vencidas > 0 && <div className="text-[11px] text-alerta">{f.m.vencidas} vencidas</div>}
                  </td>
                  <td className="p-3 text-right">
                    {gs(f.m.disponibleGs + f.m.retenidoGs)}
                    {f.m.disponibleGs > 0 && <div className="text-[11px] text-ok">{gs(f.m.disponibleGs)} para liquidar</div>}
                  </td>
                  <td className="p-3 text-carbon-500">{f.m.ultimaVenta ? fecha(f.m.ultimaVenta) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-[12px] text-carbon-500">
        Cuenta como venta todo pedido con el pago aprobado que no se canceló (entregado o en camino). Vendido es el precio de las prendas, sin envío. Activas y saldo son la foto de hoy, no dependen del período.
      </p>
    </div>
  );
}
