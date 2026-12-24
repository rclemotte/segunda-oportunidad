import Link from 'next/link';
import { requerirSesion } from '@/lib/sesion';
import { fechaHora, gs } from '@/lib/format';
import { traerTodas } from '@/lib/panelVendedor';
import { nombreCanal, nombreMedio } from '@/lib/ventaLocal';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { Kpi } from '@/components/ui/Kpi';
import { Titulo } from '@/components/ui/Titulo';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Ventas por canal' };

const PERIODOS = [
  { v: 'hoy', label: 'Hoy', dias: 0 },
  { v: '7', label: '7 días', dias: 7 },
  { v: 'mes', label: 'Este mes', dias: 0 },
  { v: '30', label: '30 días', dias: 30 },
] as const;

type Venta = {
  id: string;
  numero: number;
  total_gs: number;
  medio_pago: string;
  canal: string;
  anulada_en: string | null;
  creado_en: string;
  clientes: { nombre: string } | null;
  ventas_locales_items: { titulo: string; cantidad: number; costo_unit_gs: number | null }[];
};
type Pedido = {
  id: string;
  subtotal_gs: number;
  comision_gs: number;
  creado_en: string;
  pedido_items: { titulo: string; prenda_id: string }[];
  movimientos: { monto_gs: number; tipo: string; estado: string }[];
};
/** Una venta de cualquier canal. `neto` = lo que queda antes del costo (en Pasamanos, ya sin la comisión). */
type Fila = { id: string; href: string; texto: string; total: number; neto: number; costo: number; sinCosto: boolean; unidades: number; canal: string; medio: string; cliente?: string; anulada: boolean; en: string; numero?: number };
type Turno = {
  id: string;
  abierta_en: string;
  cerrada_en: string | null;
  monto_inicial_gs: number;
  efectivo_esperado_gs: number | null;
  efectivo_contado_gs: number | null;
  notas_cierre: string;
};

/** Medianoche de hoy (o del día 1 del mes) en Paraguay (UTC−3) */
function inicioDe(mes: boolean) {
  const ahora = new Date(Date.now() - 3 * 3600_000);
  return new Date(Date.UTC(ahora.getUTCFullYear(), ahora.getUTCMonth(), mes ? 1 : ahora.getUTCDate()) + 3 * 3600_000);
}

export default async function VentasLocal({ searchParams }: { searchParams: { periodo?: string } }) {
  const { supabase, user } = await requerirSesion('/vender/caja/ventas');
  const periodo = PERIODOS.find((p) => p.v === searchParams.periodo) ?? PERIODOS[0];
  const desde = periodo.dias ? new Date(Date.now() - periodo.dias * 86400_000) : inicioDe(periodo.v === 'mes');

  const [locales, pedidos, inventario, { data: tData }] = await Promise.all([
    traerTodas<Venta>((a, b) =>
      supabase
        .from('ventas_locales')
        .select('id, numero, total_gs, medio_pago, canal, anulada_en, creado_en, clientes(nombre), ventas_locales_items(titulo, cantidad, costo_unit_gs)')
        .eq('vendedor_id', user.id)
        .gte('creado_en', desde.toISOString())
        .order('creado_en', { ascending: false })
        .order('id')
        .range(a, b),
    ),
    traerTodas<Pedido>((a, b) =>
      supabase
        .from('pedidos')
        .select('id, subtotal_gs, comision_gs, creado_en, pedido_items(titulo, prenda_id), movimientos(monto_gs, tipo, estado)')
        .eq('vendedor_id', user.id)
        .not('estado', 'in', '(pago_en_revision,cancelado)')
        .gte('creado_en', desde.toISOString())
        .order('creado_en', { ascending: false })
        .order('id')
        .range(a, b),
    ),
    traerTodas<{ prenda_id: string; costo_gs: number | null }>((a, b) =>
      supabase.from('inventario').select('prenda_id, costo_gs').eq('vendedor_id', user.id).not('costo_gs', 'is', null).order('prenda_id').range(a, b),
    ),
    supabase
      .from('caja_turnos')
      .select('id, abierta_en, cerrada_en, monto_inicial_gs, efectivo_esperado_gs, efectivo_contado_gs, notas_cierre')
      .eq('vendedor_id', user.id)
      .order('abierta_en', { ascending: false })
      .limit(10),
  ]);

  const costos = new Map(inventario.map((x) => [x.prenda_id, x.costo_gs ?? 0]));
  const ventas: Fila[] = [
    ...locales.map((v) => ({
      id: v.id,
      href: `/vender/caja/venta/${v.id}`,
      texto: v.ventas_locales_items.map((x) => (x.cantidad > 1 ? `${x.cantidad}× ${x.titulo}` : x.titulo)).join(', '),
      total: v.total_gs,
      neto: v.total_gs,
      costo: v.ventas_locales_items.reduce((c, x) => c + x.cantidad * (x.costo_unit_gs ?? 0), 0),
      sinCosto: v.ventas_locales_items.some((x) => x.costo_unit_gs == null),
      unidades: v.ventas_locales_items.reduce((c, x) => c + x.cantidad, 0),
      canal: v.canal,
      medio: nombreMedio(v.medio_pago),
      cliente: v.clientes?.nombre,
      anulada: !!v.anulada_en,
      en: v.creado_en,
      numero: v.numero,
    })),
    // Misma cuenta que resumen_negocio() (0105): lo que Pasamanos le acredita a la tienda por el pedido
    ...pedidos.map((p) => {
      const movs = p.movimientos.filter((m) => m.tipo === 'venta' && m.estado !== 'anulado');
      return {
        id: p.id,
        href: `/vender/ventas/${p.id}`,
        texto: p.pedido_items.map((x) => x.titulo).join(', '),
        total: p.subtotal_gs,
        neto: movs.length ? movs.reduce((s, m) => s + m.monto_gs, 0) : p.subtotal_gs - p.comision_gs,
        costo: p.pedido_items.reduce((c, x) => c + (costos.get(x.prenda_id) ?? 0), 0),
        sinCosto: p.pedido_items.some((x) => !costos.has(x.prenda_id)),
        unidades: p.pedido_items.length,
        canal: 'pasamanos',
        medio: 'Pasamanos',
        anulada: false,
        en: p.creado_en,
      };
    }),
  ].sort((a, b) => b.en.localeCompare(a.en));
  const validas = ventas.filter((v) => !v.anulada);
  const total = validas.reduce((s, v) => s + v.total, 0);
  const ganancia = validas.reduce((s, v) => s + v.neto - v.costo, 0);
  const costo = validas.reduce((s, v) => s + v.costo, 0);
  const sinCosto = validas.some((v) => v.sinCosto);
  const unidades = validas.reduce((s, v) => s + v.unidades, 0);
  const agrupar = (k: 'medio' | 'canal') =>
    Object.entries(validas.reduce<Record<string, number>>((a, v) => ({ ...a, [v[k]]: (a[v[k]] ?? 0) + v.total }), {})).sort((a, b) => b[1] - a[1]);
  const MOSTRAR = 200;

  return (
    <div className="contenedor max-w-4xl pt-4 md:pt-8">
      <Titulo titulo="Ventas por canal" subtitulo="Pasamanos y todo lo que registrás vos" volver="/vender" />
      <div className="sin-scroll -mx-4 mb-4 flex gap-1.5 overflow-x-auto px-4">
        {PERIODOS.map((p) => (
          <Link key={p.v} href={`/vender/caja/ventas?periodo=${p.v}`} className={`chip h-10 shrink-0 px-3.5 text-[13px] ${p.v === periodo.v ? 'chip-activo' : ''}`}>{p.label}</Link>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi titulo="Vendido" valor={gs(total)} nota={`${validas.length} ventas · ${unidades} unidades`} />
        <Kpi titulo="Ticket promedio" valor={gs(validas.length ? total / validas.length : 0)} />
        <Kpi titulo="Costo de lo vendido" valor={gs(costo)} nota={sinCosto ? 'hay productos sin costo cargado' : undefined} />
        <Kpi titulo="Ganancia estimada" valor={gs(ganancia)} nota="ya sin la comisión de Pasamanos" />
      </div>

      {validas.length > 0 && (
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {([['Por medio de pago', agrupar('medio'), (x: string) => x], ['Por canal', agrupar('canal'), nombreCanal]] as const).map(([titulo, filas, nombre]) => (
            <div key={titulo} className="tarjeta p-4 text-sm">
              <p className="etiqueta-campo">{titulo}</p>
              <ul className="space-y-1">
                {filas.map(([k, v]) => (
                  <li key={k} className="flex justify-between"><span>{nombre(k)}</span><b>{gs(v)}</b></li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}

      <h2 className="mb-3 mt-6 text-lg font-extrabold text-tinta">Ventas</h2>
      {ventas.length ? (
        <ul className="space-y-2">
          {ventas.slice(0, MOSTRAR).map((v) => (
            <li key={v.id} className={`tarjeta flex items-center gap-3 p-3 text-sm ${v.anulada ? 'opacity-60' : ''}`}>
              <Link href={v.href} className="flex min-w-0 flex-1 items-center gap-3">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-bold">{v.texto}</span>
                  <span className="block text-[12px] text-carbon-500">
                    {v.numero && `#${v.numero} · `}{fechaHora(v.en)} · {nombreCanal(v.canal)}
                    {v.canal !== 'pasamanos' && ` · ${v.medio}`}
                    {v.cliente && ` · ${v.cliente}`}
                  </span>
                </span>
                <span className="shrink-0 text-right"><span className="block font-extrabold text-violeta">{gs(v.total)}</span>{v.anulada && <Etiqueta tono="error">Anulada</Etiqueta>}</span>
              </Link>
            </li>
          ))}
          {ventas.length > MOSTRAR && <li className="text-[13px] text-carbon-500">Se muestran las últimas {MOSTRAR}. Los totales de arriba cuentan todas.</li>}
        </ul>
      ) : (
        <p className="text-sm text-carbon-500">No hay ventas en este período.</p>
      )}

      <h2 className="mb-3 mt-8 text-lg font-extrabold text-tinta">Últimos turnos de caja</h2>
      {(tData ?? []).length ? (
        <ul className="space-y-2">
          {((tData ?? []) as Turno[]).map((t) => {
            const dif = t.efectivo_contado_gs != null && t.efectivo_esperado_gs != null ? t.efectivo_contado_gs - t.efectivo_esperado_gs : null;
            return (
              <li key={t.id} className="tarjeta flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
                <div>
                  <p className="font-bold">
                    {fechaHora(t.abierta_en)} → {t.cerrada_en ? fechaHora(t.cerrada_en) : 'abierta'}
                  </p>
                  <p className="text-[12px] text-carbon-500">
                    Inicial {gs(t.monto_inicial_gs)}
                    {t.cerrada_en && ` · esperado ${gs(t.efectivo_esperado_gs)} · contado ${gs(t.efectivo_contado_gs)}`}
                    {t.notas_cierre && ` · ${t.notas_cierre}`}
                  </p>
                </div>
                {!t.cerrada_en ? (
                  <Etiqueta tono="ok">Abierta</Etiqueta>
                ) : dif === 0 ? (
                  <Etiqueta tono="ok">Cuadró</Etiqueta>
                ) : (
                  <Etiqueta tono="alerta">{dif! > 0 ? `Sobró ${gs(dif)}` : `Faltó ${gs(-dif!)}`}</Etiqueta>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-sm text-carbon-500">Todavía no abriste la caja.</p>
      )}
    </div>
  );
}
