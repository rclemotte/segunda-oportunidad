import Link from 'next/link';
import { requerirSesion } from '@/lib/sesion';
import { fechaHora, gs } from '@/lib/format';
import { nombreCanal, nombreMedio } from '@/lib/ventaLocal';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { Kpi } from '@/components/ui/Kpi';
import { Titulo } from '@/components/ui/Titulo';
import { BotonAnular } from '../BotonAnular';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Ventas del local' };

const PERIODOS = [
  { v: 'hoy', label: 'Hoy', dias: 0 },
  { v: '7', label: '7 días', dias: 7 },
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
  sucursales: { nombre: string } | null;
  ventas_locales_items: { titulo: string; cantidad: number; costo_unit_gs: number | null }[];
};
type Turno = {
  id: string;
  abierta_en: string;
  cerrada_en: string | null;
  monto_inicial_gs: number;
  efectivo_esperado_gs: number | null;
  efectivo_contado_gs: number | null;
  notas_cierre: string;
  sucursales: { nombre: string } | null;
};

/** Medianoche de hoy en Paraguay (UTC−3) */
function inicioDeHoy() {
  const ahora = new Date(Date.now() - 3 * 3600_000);
  return new Date(Date.UTC(ahora.getUTCFullYear(), ahora.getUTCMonth(), ahora.getUTCDate()) + 3 * 3600_000);
}

export default async function VentasLocal({ searchParams }: { searchParams: { periodo?: string } }) {
  const { supabase, user } = await requerirSesion('/vender/caja/ventas');
  const periodo = PERIODOS.find((p) => p.v === searchParams.periodo) ?? PERIODOS[0];
  const desde = periodo.dias ? new Date(Date.now() - periodo.dias * 86400_000) : inicioDeHoy();

  const [{ data: vData }, { data: tData }] = await Promise.all([
    supabase
      .from('ventas_locales')
      .select('id, numero, total_gs, medio_pago, canal, anulada_en, creado_en, clientes(nombre), sucursales(nombre), ventas_locales_items(titulo, cantidad, costo_unit_gs)')
      .eq('vendedor_id', user.id)
      .gte('creado_en', desde.toISOString())
      .order('creado_en', { ascending: false })
      .limit(500),
    supabase
      .from('caja_turnos')
      .select('id, abierta_en, cerrada_en, monto_inicial_gs, efectivo_esperado_gs, efectivo_contado_gs, notas_cierre, sucursales(nombre)')
      .eq('vendedor_id', user.id)
      .order('abierta_en', { ascending: false })
      .limit(10),
  ]);

  const ventas = (vData ?? []) as unknown as Venta[];
  const validas = ventas.filter((v) => !v.anulada_en);
  const total = validas.reduce((s, v) => s + v.total_gs, 0);
  const costo = validas.reduce((s, v) => s + v.ventas_locales_items.reduce((c, i) => c + i.cantidad * (i.costo_unit_gs ?? 0), 0), 0);
  const sinCosto = validas.some((v) => v.ventas_locales_items.some((i) => i.costo_unit_gs == null));
  const unidades = validas.reduce((s, v) => s + v.ventas_locales_items.reduce((c, i) => c + i.cantidad, 0), 0);
  const agrupar = (k: 'medio_pago' | 'canal') =>
    Object.entries(validas.reduce<Record<string, number>>((a, v) => ({ ...a, [v[k]]: (a[v[k]] ?? 0) + v.total_gs }), {})).sort((a, b) => b[1] - a[1]);
  const hayCentral = 'Casa central'; // ventas sin sucursal
  const porSucursal = Object.entries(
    validas.reduce<Record<string, number>>((a, v) => {
      const k = v.sucursales?.nombre ?? hayCentral;
      return { ...a, [k]: (a[k] ?? 0) + v.total_gs };
    }, {}),
  ).sort((a, b) => b[1] - a[1]);

  return (
    <div className="contenedor max-w-4xl pt-4 md:pt-8">
      <Titulo titulo="Ventas y cierres de caja" subtitulo="Ventas fuera de Pasamanos (sin comisión)" volver="/vender/caja" />
      <div className="mb-4 flex gap-2">
        {PERIODOS.map((p) => (
          <Link key={p.v} href={`/vender/caja/ventas?periodo=${p.v}`} className={`chip ${p.v === periodo.v ? 'chip-activo' : ''}`}>{p.label}</Link>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi titulo="Vendido" valor={gs(total)} nota={`${validas.length} ventas · ${unidades} unidades`} />
        <Kpi titulo="Ticket promedio" valor={gs(validas.length ? total / validas.length : 0)} />
        <Kpi titulo="Costo de lo vendido" valor={gs(costo)} nota={sinCosto ? 'hay productos sin costo cargado' : undefined} />
        <Kpi titulo="Ganancia bruta" valor={gs(total - costo)} />
      </div>

      {validas.length > 0 && (
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {([['Por medio de pago', agrupar('medio_pago'), nombreMedio], ['Por canal', agrupar('canal'), nombreCanal]] as const).map(([titulo, filas, nombre]) => (
            <div key={titulo} className="tarjeta p-4 text-sm">
              <p className="etiqueta-campo">{titulo}</p>
              <ul className="space-y-1">
                {filas.map(([k, v]) => (
                  <li key={k} className="flex justify-between"><span>{nombre(k)}</span><b>{gs(v)}</b></li>
                ))}
              </ul>
            </div>
          ))}
          {porSucursal.length > 1 && (
            <div className="tarjeta p-4 text-sm sm:col-span-2">
              <p className="etiqueta-campo">Por sucursal</p>
              <ul className="space-y-1">
                {porSucursal.map(([k, v]) => (
                  <li key={k} className="flex justify-between"><span>{k}</span><b>{gs(v)}</b></li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      <h2 className="mb-3 mt-6 text-lg font-extrabold text-violeta">Ventas</h2>
      {ventas.length ? (
        <ul className="space-y-2">
          {ventas.map((v) => (
            <li key={v.id} className={`tarjeta flex flex-wrap items-center gap-3 p-3 text-sm ${v.anulada_en ? 'opacity-60' : ''}`}>
              <Link href={`/vender/caja/venta/${v.id}`} className="min-w-0 flex-1">
                <p className="truncate font-bold">
                  #{v.numero} · {v.ventas_locales_items.map((i) => (i.cantidad > 1 ? `${i.cantidad}× ${i.titulo}` : i.titulo)).join(', ')}
                </p>
                <p className="text-[12px] text-carbon-500">
                  {fechaHora(v.creado_en)} · {nombreMedio(v.medio_pago)} · {nombreCanal(v.canal)}
                  {v.clientes && ` · ${v.clientes.nombre}`}
                  {v.sucursales && ` · ${v.sucursales.nombre}`}
                </p>
              </Link>
              <span className="font-extrabold text-violeta">{gs(v.total_gs)}</span>
              {v.anulada_en ? <Etiqueta tono="error">Anulada</Etiqueta> : <BotonAnular id={v.id} numero={v.numero} />}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-carbon-500">No hay ventas en este período.</p>
      )}

      <h2 className="mb-3 mt-8 text-lg font-extrabold text-violeta">Últimos turnos de caja</h2>
      {(tData ?? []).length ? (
        <ul className="space-y-2">
          {((tData ?? []) as unknown as Turno[]).map((t) => {
            const dif = t.efectivo_contado_gs != null && t.efectivo_esperado_gs != null ? t.efectivo_contado_gs - t.efectivo_esperado_gs : null;
            return (
              <li key={t.id} className="tarjeta flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
                <div>
                  <p className="font-bold">
                    {t.sucursales && `${t.sucursales.nombre} · `}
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
