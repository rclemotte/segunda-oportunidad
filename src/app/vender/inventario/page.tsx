import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Boxes, History, Lock, Plus } from 'lucide-react';
import { requerirSesion } from '@/lib/sesion';
import { fechaHora, gs } from '@/lib/format';
import { planDelVendedor } from '@/lib/planes';
import { urlFoto } from '@/lib/storage';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { Kpi } from '@/components/ui/Kpi';
import { Titulo } from '@/components/ui/Titulo';
import { Vacio } from '@/components/ui/Vacio';
import { ControlStock } from './ControlStock';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Inventario' };

type Fila = {
  id: string;
  titulo: string;
  talle: string;
  precio_gs: number;
  fotos: string[];
  estado: string;
  stock: number;
  destacada: boolean;
};
type Inv = { prenda_id: string; sku: string; costo_gs: number | null };
type Mov = { id: number; prenda_id: string; cantidad: number; stock_resultante: number; motivo: string; creado_en: string };

const MOTIVOS: Record<string, string> = {
  alta: 'Alta',
  ajuste: 'Ajuste',
  venta: 'Venta en Pasamanos',
  devolucion: 'Devolución',
  venta_local: 'Venta en local',
};

/** Pocas unidades: avisa para reponer */
const STOCK_BAJO = 2;

export default async function Inventario({ searchParams }: { searchParams: { filtro?: string; q?: string } }) {
  const { supabase, user } = await requerirSesion('/vender/inventario');
  const { data: vendedor } = await supabase.from('vendedores').select('plan, plan_vence_en').eq('perfil_id', user.id).maybeSingle();
  if (!vendedor) redirect('/vender');
  const { plan, comision } = await planDelVendedor(supabase, vendedor);

  if (!plan.inventario) {
    return (
      <div className="contenedor max-w-3xl pt-4 md:pt-8">
        <Titulo titulo="Inventario" volver="/vender" />
        <Vacio
          icono={Lock}
          titulo="El inventario es parte de los planes pagos"
          texto="Cargá varias unidades por producto, con SKU y costo, y mirá cuánto vale tu stock y cuánto ganás por venta. Desde el plan Habitual."
          accion={{ href: '/vender/suscripcion', label: 'Ver planes' }}
        />
      </div>
    );
  }

  const [{ data: prendasData }, { data: invData }, { data: movData }, { data: reponerData }] = await Promise.all([
    supabase
      .from('prendas')
      .select('id, titulo, talle, precio_gs, fotos, estado, stock, destacada')
      .eq('vendedor_id', user.id)
      .neq('estado', 'retirada')
      .order('titulo'),
    supabase.from('inventario').select('prenda_id, sku, costo_gs').eq('vendedor_id', user.id),
    supabase.from('movimientos_stock').select('id, prenda_id, cantidad, stock_resultante, motivo, creado_en').eq('vendedor_id', user.id).order('creado_en', { ascending: false }).limit(15),
    // Tuvo varias unidades y le quedan 2 o menos (0105). Es lo que cuenta la insignia del panel.
    supabase.rpc('productos_por_reponer'),
  ]);

  const inv = new Map(((invData ?? []) as Inv[]).map((i) => [i.prenda_id, i]));
  const reponer = new Set((reponerData ?? []) as string[]);
  const todas = (prendasData ?? []) as Fila[];
  const q = (searchParams.q ?? '').trim().toLowerCase();
  const filas = todas.filter((p) => {
    if (q && !`${p.titulo} ${inv.get(p.id)?.sku ?? ''}`.toLowerCase().includes(q)) return false;
    if (searchParams.filtro === 'reponer') return reponer.has(p.id);
    if (searchParams.filtro === 'bajo') return p.stock > 0 && p.stock <= STOCK_BAJO;
    if (searchParams.filtro === 'agotado') return p.stock === 0;
    return true;
  });
  const titulos = new Map(todas.map((p) => [p.id, p.titulo]));

  const unidades = todas.reduce((s, p) => s + p.stock, 0);
  const valorVenta = todas.reduce((s, p) => s + p.stock * p.precio_gs, 0);
  const valorCosto = todas.reduce((s, p) => s + p.stock * (inv.get(p.id)?.costo_gs ?? 0), 0);
  const sinCosto = todas.filter((p) => p.stock > 0 && !inv.get(p.id)?.costo_gs).length;
  const bajos = todas.filter((p) => p.stock > 0 && p.stock <= STOCK_BAJO).length;
  const agotados = todas.filter((p) => p.stock === 0).length;
  const neto = (precio: number) => precio - Math.round((precio * comision) / 100);

  const filtros = [
    { v: '', label: `Todos (${todas.length})` },
    ...(reponer.size ? [{ v: 'reponer', label: `Para reponer (${todas.filter((p) => reponer.has(p.id)).length})` }] : []),
    { v: 'bajo', label: `Stock bajo (${bajos})` },
    { v: 'agotado', label: `Agotados (${agotados})` },
  ];

  return (
    <div className="contenedor max-w-5xl pt-4 md:pt-8">
      <Titulo titulo="Inventario" subtitulo={`Plan ${plan.nombre} · comisión ${comision}%`} volver="/vender" />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi titulo="Unidades en stock" valor={unidades.toLocaleString('es-PY')} nota={`${todas.length} productos`} />
        <Kpi titulo="Valor a precio de venta" valor={gs(valorVenta)} />
        <Kpi titulo="Valor a costo" valor={gs(valorCosto)} nota={sinCosto ? `${sinCosto} sin costo cargado` : undefined} />
        <Kpi titulo="Ganancia si vendés todo" valor={gs(todas.reduce((s, p) => s + p.stock * neto(p.precio_gs), 0) - valorCosto)} nota="después de la comisión" />
      </div>

      <form className="mt-5 flex flex-wrap items-center gap-2" action="/vender/inventario">
        {filtros.map((f) => (
          <Link
            key={f.v}
            href={`/vender/inventario${f.v ? `?filtro=${f.v}` : ''}`}
            className={`chip ${(searchParams.filtro ?? '') === f.v ? 'chip-activo' : ''}`}
          >
            {f.label}
          </Link>
        ))}
        <input name="q" defaultValue={searchParams.q} className="campo h-10 max-w-[220px] flex-1" placeholder="Buscar por nombre o SKU" />
        {searchParams.filtro && <input type="hidden" name="filtro" value={searchParams.filtro} />}
        <Link href="/vender/publicar" className="btn-acento ml-auto h-10 px-4 text-sm">
          <Plus className="h-4 w-4" /> Nuevo producto
        </Link>
      </form>

      {filas.length ? (
        <div className="tarjeta mt-4 overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b border-carbon/5 text-left text-[12px] text-carbon-500">
                <th className="p-3">Producto</th>
                <th className="p-3">SKU</th>
                <th className="p-3 text-right">Costo</th>
                <th className="p-3 text-right">Precio</th>
                <th className="p-3 text-right">Ganancia / u.</th>
                <th className="p-3">Stock</th>
              </tr>
            </thead>
            <tbody>
              {filas.map((p) => {
                const i = inv.get(p.id);
                const ganancia = i?.costo_gs ? neto(p.precio_gs) - i.costo_gs : null;
                return (
                  <tr key={p.id} className="border-b border-carbon/5 last:border-0">
                    <td className="p-3">
                      <Link href={`/vender/prendas/${p.id}`} className="flex items-center gap-2">
                        <img src={urlFoto(p.fotos[0])} alt="" className="h-12 w-10 shrink-0 rounded-lg object-cover" />
                        <span className="min-w-0">
                          <span className="block max-w-[220px] truncate font-bold">{p.titulo}</span>
                          <span className="flex items-center gap-1 text-[12px] text-carbon-500">
                            Talle {p.talle}
                            {p.estado === 'reservada' && <Etiqueta tono="alerta">Reservada</Etiqueta>}
                            {p.estado === 'pausada' && <Etiqueta tono="gris">Pausada</Etiqueta>}
                            {p.destacada && <Etiqueta tono="ok">Destacado</Etiqueta>}
                          </span>
                        </span>
                      </Link>
                    </td>
                    <td className="p-3 text-carbon-500">{i?.sku || '—'}</td>
                    <td className="p-3 text-right">{i?.costo_gs ? gs(i.costo_gs) : '—'}</td>
                    <td className="p-3 text-right font-bold text-violeta">{gs(p.precio_gs)}</td>
                    <td className={`p-3 text-right ${ganancia === null ? 'text-carbon-500' : ganancia >= 0 ? 'text-ok' : 'text-error'}`}>
                      {ganancia === null ? '—' : gs(ganancia)}
                    </td>
                    <td className="p-3">
                      <div className="flex items-center gap-2">
                        <ControlStock id={p.id} stock={p.stock} bloqueado={p.estado === 'reservada'} />
                        {p.stock === 0 ? (
                          <Etiqueta tono="error">Agotado</Etiqueta>
                        ) : p.stock <= STOCK_BAJO ? (
                          <Etiqueta tono="alerta">Bajo</Etiqueta>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="mt-4">
          <Vacio icono={Boxes} titulo="No hay productos para mostrar" accion={{ href: '/vender/publicar', label: 'Cargar un producto' }} />
        </div>
      )}

      <h2 className="mb-3 mt-8 flex items-center gap-2 text-lg font-extrabold text-tinta">
        <History className="h-5 w-5" /> Últimos movimientos de stock
      </h2>
      {(movData ?? []).length ? (
        <ul className="tarjeta divide-y divide-carbon/5 text-sm">
          {((movData ?? []) as Mov[]).map((m) => (
            <li key={m.id} className="flex items-center justify-between gap-3 p-3">
              <span className="min-w-0">
                <span className="block truncate font-bold">{titulos.get(m.prenda_id) ?? 'Producto'}</span>
                <span className="text-[12px] text-carbon-500">
                  {MOTIVOS[m.motivo] ?? m.motivo} · {fechaHora(m.creado_en)}
                </span>
              </span>
              <span className="shrink-0 text-right">
                <span className={`block font-extrabold ${m.cantidad >= 0 ? 'text-ok' : 'text-error'}`}>
                  {m.cantidad > 0 ? `+${m.cantidad}` : m.cantidad}
                </span>
                <span className="text-[11px] text-carbon-500">quedan {m.stock_resultante}</span>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-carbon-500">Todavía no hay movimientos.</p>
      )}
    </div>
  );
}
