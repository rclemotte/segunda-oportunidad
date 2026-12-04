import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { requerirAdmin } from '@/lib/sesion';
import { fecha, gs } from '@/lib/format';
import { ESTADOS_PEDIDO, nombreCategoria } from '@/lib/catalogo';
import { linkWhatsapp } from '@/lib/whatsapp';
import { PERIODOS, periodoDesde, todasLasFilas } from '@/lib/ventas';
import { vendedoresConMetricas } from '@/lib/ventasDatos';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { Kpi } from '@/components/ui/Kpi';

type Pedido = {
  id: string;
  estado: string;
  subtotal_gs: number;
  comision_gs: number;
  creado_en: string;
  compras: { numero: number } | null;
  pedido_items: { titulo: string; talle: string; precio_gs: number; prendas: { categoria: string; marca: string } | null }[];
};

const MES = new Intl.DateTimeFormat('es-PY', { month: 'short', year: '2-digit', timeZone: 'America/Asuncion' });

function ranking(pares: [string, number][]) {
  const m = new Map<string, { n: number; gs: number }>();
  pares.forEach(([k, v]) => {
    const x = m.get(k) ?? { n: 0, gs: 0 };
    m.set(k, { n: x.n + 1, gs: x.gs + v });
  });
  return Array.from(m.entries()).sort((a, b) => b[1].gs - a[1].gs).slice(0, 5);
}

export default async function DetalleVendedor({ params, searchParams }: { params: { id: string }; searchParams: { periodo?: string } }) {
  const { supabase } = await requerirAdmin();
  const { periodo, desde } = periodoDesde(searchParams.periodo);

  const [[fila], { data: priv }, pedidos] = await Promise.all([
    vendedoresConMetricas(supabase, desde, params.id),
    supabase.from('vendedores_privado').select('nombre_completo, whatsapp').eq('perfil_id', params.id).maybeSingle(),
    todasLasFilas<Pedido>((a, b) =>
      supabase
        .from('pedidos')
        .select('id, estado, subtotal_gs, comision_gs, creado_en, compras(numero), pedido_items(titulo, talle, precio_gs, prendas(categoria, marca))')
        .eq('vendedor_id', params.id)
        .order('creado_en', { ascending: false })
        .range(a, b) as unknown as PromiseLike<{ data: Pedido[] | null; error: { message: string } | null }>,
    ),
  ]);
  if (!fila) notFound();
  const m = fila.m;

  const vendidos = pedidos.filter((p) => p.estado !== 'cancelado' && p.estado !== 'pago_en_revision');
  const enPeriodo = desde ? vendidos.filter((p) => p.creado_en >= desde) : vendidos;
  const items = enPeriodo.flatMap((p) => p.pedido_items);
  const categorias = ranking(items.map((it) => [nombreCategoria(it.prendas?.categoria ?? ''), Number(it.precio_gs)]));
  const marcas = ranking(items.map((it) => [it.prendas?.marca?.trim() || 'Sin marca', Number(it.precio_gs)]));

  // Últimos 6 meses (siempre, sin importar el período elegido)
  const meses = Array.from({ length: 6 }, (_, i) => {
    const d = new Date();
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() - (5 - i));
    const clave = d.toISOString().slice(0, 7);
    const del = vendidos.filter((p) => p.creado_en.slice(0, 7) === clave);
    return { nombre: MES.format(d), ventas: del.length, gs: del.reduce((a, p) => a + Number(p.subtotal_gs), 0) };
  });
  const maxMes = Math.max(1, ...meses.map((x) => x.gs));
  const w = linkWhatsapp(priv?.whatsapp);

  return (
    <div className="space-y-5">
      <Link href={`/admin/ventas?periodo=${periodo}`} className="inline-flex items-center gap-1 text-sm font-semibold text-violeta"><ArrowLeft className="h-4 w-4" /> Todos los vendedores</Link>

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-violeta">{fila.alias}</h2>
          <p className="text-sm text-carbon-500">
            {priv?.nombre_completo} · {fila.ciudad} · vende desde {fecha(fila.creado_en)}
            {w && <> · <a href={w} target="_blank" rel="noreferrer" className="font-semibold text-violeta underline">WhatsApp</a></>}
          </p>
        </div>
        <div className="flex flex-wrap gap-2 text-sm">
          {PERIODOS.map((p) => (
            <Link key={p.valor} href={`/admin/ventas/${params.id}?periodo=${p.valor}`} className={`chip ${periodo === p.valor ? 'chip-activo' : ''}`}>{p.nombre}</Link>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi titulo="Vendido" valor={gs(m.montoGs)} nota={`${m.ventas} ventas · ${m.prendasVendidas} prendas`} />
        <Kpi titulo="Comisión Pasamanos" valor={gs(m.comisionGs)} nota={`neto vendedor ${gs(m.netoGs)}`} />
        <Kpi titulo="Ticket promedio" valor={m.ventas ? gs(m.ticketGs) : '—'} nota={`${m.entregados} entregados · ${m.enCurso} en curso · ${m.cancelados} cancelados`} />
        <Kpi titulo="Publicaciones" valor={`${m.activas} activas`} nota={`${m.vencidas} vencidas · ${m.pausadas} pausadas${m.conversionPct !== null ? ` · ${m.conversionPct}% vendido` : ''}`} />
        <Kpi titulo="Retenido" valor={gs(m.retenidoGs)} nota="pedidos sin entregar" />
        <Kpi titulo="Para liquidar" valor={gs(m.disponibleGs)} nota="entregado, falta transferir" />
        <Kpi titulo="Ya pagado" valor={gs(m.pagadoGs)} nota="desde siempre" />
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <section className="tarjeta p-4">
          <h3 className="mb-3 font-extrabold text-violeta">Últimos 6 meses</h3>
          <ul className="space-y-2 text-sm">
            {meses.map((x) => (
              <li key={x.nombre} className="grid grid-cols-[52px_1fr_auto] items-center gap-2">
                <span className="text-carbon-500">{x.nombre}</span>
                <span className="h-2 rounded-full bg-carbon/5"><span className="block h-2 rounded-full bg-violeta" style={{ width: `${(x.gs / maxMes) * 100}%` }} /></span>
                <span className="text-right text-[12px]"><b>{gs(x.gs)}</b> · {x.ventas}</span>
              </li>
            ))}
          </ul>
        </section>
        {[{ t: 'Lo que más vende (categoría)', d: categorias }, { t: 'Marcas que más vende', d: marcas }].map((b) => (
          <section key={b.t} className="tarjeta p-4">
            <h3 className="mb-3 font-extrabold text-violeta">{b.t}</h3>
            {!b.d.length ? <p className="text-sm text-carbon-500">Sin ventas en el período.</p> : (
              <ul className="space-y-1.5 text-sm">
                {b.d.map(([k, v]) => (
                  <li key={k} className="flex justify-between gap-2"><span>{k} <span className="text-carbon-500">· {v.n}</span></span><b>{gs(v.gs)}</b></li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>

      <section>
        <h3 className="mb-2 font-extrabold text-violeta">Pedidos</h3>
        {!pedidos.length ? <p className="text-sm text-carbon-500">Todavía no tiene pedidos.</p> : (
          <ul className="tarjeta divide-y divide-carbon/5 px-4 text-sm">
            {pedidos.slice(0, 50).map((p) => {
              const e = ESTADOS_PEDIDO[p.estado];
              return (
                <li key={p.id} className="flex flex-wrap items-center gap-2 py-3">
                  <span className="w-20 text-carbon-500">{fecha(p.creado_en)}</span>
                  <span className="flex-1">
                    <b>#{p.compras?.numero}</b> · {p.pedido_items.map((it) => `${it.titulo} (${it.talle})`).join(', ')}
                  </span>
                  <Etiqueta tono={e?.tono ?? 'gris'}>{e?.nombre ?? p.estado}</Etiqueta>
                  <b className="w-28 text-right">{gs(p.subtotal_gs)}</b>
                </li>
              );
            })}
          </ul>
        )}
        {pedidos.length > 50 && <p className="mt-2 text-[12px] text-carbon-500">Se muestran los últimos 50 de {pedidos.length}.</p>}
      </section>
    </div>
  );
}
