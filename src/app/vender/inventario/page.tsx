import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Camera, Lock, ShoppingBasket } from 'lucide-react';
import { requerirSesion } from '@/lib/sesion';
import { gs } from '@/lib/format';
import type { FilaInventario, MovimientoStock } from '@/lib/inventario';
import { traerTodas } from '@/lib/panelVendedor';
import { planDelVendedor } from '@/lib/planes';
import { Titulo } from '@/components/ui/Titulo';
import { Vacio } from '@/components/ui/Vacio';
import { ListaInventario, type ProductoInv } from './ListaInventario';
import { Movimientos } from './Movimientos';
import { Pestanas } from './Pestanas';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Inventario' };

type Fila = { id: string; titulo: string; talle: string; color: string | null; precio_gs: number; fotos: string[] | null; estado: string; stock: number };
const MOVIMIENTOS = 100;

export default async function Inventario({ searchParams }: { searchParams: { filtro?: string; ver?: string } }) {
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

  const prendas = await traerTodas<Fila>((a, b) =>
    supabase.from('prendas').select('id, titulo, talle, color, precio_gs, fotos, estado, stock').eq('vendedor_id', user.id).neq('estado', 'retirada').order('titulo').order('id').range(a, b),
  );

  if (searchParams.ver === 'movimientos') {
    const { data } = await supabase.from('movimientos_stock').select('id, prenda_id, cantidad, stock_resultante, motivo, creado_en').eq('vendedor_id', user.id).order('creado_en', { ascending: false }).order('id', { ascending: false }).limit(MOVIMIENTOS);
    const movimientos = (data ?? []) as MovimientoStock[];
    return (
      <div className="contenedor max-w-lg pt-4 md:pt-8">
        <Titulo titulo="Inventario" subtitulo="Todo lo que entró y salió" volver="/vender" />
        <Pestanas activa="movimientos" compras={plan.punto_venta} />
        <Movimientos movimientos={movimientos} titulos={new Map(prendas.map((p) => [p.id, `${p.titulo} · ${p.talle}`]))} />
        {movimientos.length === MOVIMIENTOS && <p className="mt-2 text-[12.5px] text-carbon-500">Se muestran los últimos {MOVIMIENTOS}. En cada producto está su historial.</p>}
      </div>
    );
  }

  const [inventario, reservas, { data: reponerData }] = await Promise.all([
    traerTodas<FilaInventario>((a, b) => supabase.from('inventario').select('*').eq('vendedor_id', user.id).order('prenda_id').range(a, b)),
    // Vendido en Pasamanos y sin entregar: ya salió del stock, pero sigue en la tienda
    traerTodas<{ prenda_id: string | null }>((a, b) =>
      supabase.from('pedido_items').select('id, prenda_id, pedidos!inner(vendedor_id, estado)').eq('pedidos.vendedor_id', user.id).not('pedidos.estado', 'in', '(entregado,cancelado)').order('id').range(a, b),
    ),
    // Lo mismo que cuenta la insignia del panel
    supabase.rpc('productos_por_reponer'),
  ]);
  const inv = new Map(inventario.map((i) => [i.prenda_id, i]));
  const reponer = new Set((reponerData ?? []) as string[]);
  const reservado = new Map<string, number>();
  for (const r of reservas) if (r.prenda_id) reservado.set(r.prenda_id, (reservado.get(r.prenda_id) ?? 0) + 1);
  const productos: ProductoInv[] = prendas.map((p) => {
    const i = inv.get(p.id);
    return { id: p.id, titulo: p.titulo, talle: p.talle, color: p.color ?? '', precio: p.precio_gs, stock: p.stock, reservado: reservado.get(p.id) ?? 0, foto: p.fotos?.[0] ?? null, estado: p.estado, sku: i?.sku ?? '', codigo: i?.codigo_barras ?? '', modelo: i?.modelo_id ?? null, reponer: reponer.has(p.id) };
  });

  const unidades = prendas.reduce((s, p) => s + p.stock, 0);
  const valorVenta = prendas.reduce((s, p) => s + p.stock * p.precio_gs, 0);
  const valorCosto = prendas.reduce((s, p) => s + p.stock * (inv.get(p.id)?.costo_gs ?? 0), 0);
  const sinCosto = prendas.filter((p) => p.stock > 0 && !inv.get(p.id)?.costo_gs).length;

  return (
    <div className="contenedor max-w-lg pt-4 md:pt-8">
      <Titulo titulo="Inventario" subtitulo={`${productos.length} ${productos.length === 1 ? 'producto' : 'productos'}`} volver="/vender" />
      <Pestanas activa="productos" compras={plan.punto_venta} />

      <section className="tarjeta p-3.5" aria-label="Resumen del inventario">
        <dl className="grid grid-cols-3 divide-x divide-violeta-100 text-center">
          {[
            ['Disponible', `${unidades.toLocaleString('es-PY').replace(/,/g, '.')} unid.`],
            ['Reservado', `${reservas.length} unid.`],
            ['Te costó', gs(valorCosto)],
          ].map(([t, v]) => (
            <div key={t} className="min-w-0 px-1"><dt className="text-[11.5px] text-carbon-500">{t}</dt><dd className="whitespace-nowrap text-[clamp(12px,3.6vw,16px)] font-extrabold text-tinta">{v}</dd></div>
          ))}
        </dl>
        <p className="mt-2.5 border-t border-violeta-100 pt-2.5 text-[12.5px] leading-snug text-carbon-500">
          Si vendés todo entran <b className="text-tinta">{gs(valorVenta)}</b>
          {sinCosto > 0 ? <>. {sinCosto === 1 ? 'A 1 producto le falta' : `A ${sinCosto} productos les falta`} el costo para calcular tu ganancia.</> : <> y ganás <b className="text-ok">{gs(valorVenta - valorCosto)}</b>{comision > 0 && ` (en Pasamanos se descuenta ${comision}%)`}.</>}
        </p>
      </section>

      <div className="my-3 grid grid-cols-2 gap-2">
        {plan.punto_venta && <Link href="/vender/compras/nueva" className="btn min-w-0 bg-lima px-2 text-[13.5px] text-violeta-800 hover:bg-lima-600"><ShoppingBasket className="h-4 w-4 shrink-0" /> Registrar compra</Link>}
        <Link href="/vender/publicar" className={`btn-secundario min-w-0 px-2 text-[13.5px] ${plan.punto_venta ? '' : 'col-span-2'}`}><Camera className="h-4 w-4 shrink-0" /> Publicar prenda</Link>
      </div>

      <ListaInventario productos={productos} filtroInicial={searchParams.filtro} />
    </div>
  );
}
