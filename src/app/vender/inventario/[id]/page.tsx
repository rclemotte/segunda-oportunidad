import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { Camera, ChevronRight, Pencil, ShoppingBasket } from 'lucide-react';
import { requerirSesion } from '@/lib/sesion';
import { diaMes } from '@/lib/ventaLocal';
import { gs } from '@/lib/format';
import type { FilaInventario, MovimientoStock } from '@/lib/inventario';
import { traerTodas } from '@/lib/panelVendedor';
import { planDelVendedor } from '@/lib/planes';
import { urlFoto } from '@/lib/storage';
import { Aviso } from '@/components/ui/Aviso';
import { Titulo } from '@/components/ui/Titulo';
import { ControlStock } from '../ControlStock';
import { Movimientos } from '../Movimientos';
import { FormInventario } from './FormInventario';
import { textoTalle } from '@/lib/catalogo';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Producto' };

type UltimaCompra = { cantidad: number; costo_unit_gs: number; compras_mercaderia: { id: string; fecha: string; anulada_en: string | null; proveedores_tienda: { nombre: string } | null } };
const HISTORIAL = 20;

export default async function ProductoInventario({ params }: { params: { id: string } }) {
  const { supabase, user } = await requerirSesion('/vender/inventario');
  const [{ data: p }, { data: vendedor }, { data: invData }, movimientos, { count: reservado }, { data: comprasData }] = await Promise.all([
    supabase.from('prendas').select('id, titulo, talle, color, precio_gs, precio_lista_gs, fotos, estado, stock').eq('id', params.id).eq('vendedor_id', user.id).maybeSingle(),
    supabase.from('vendedores').select('plan, plan_vence_en').eq('perfil_id', user.id).maybeSingle(),
    supabase.from('inventario').select('*').eq('prenda_id', params.id).maybeSingle(),
    traerTodas<MovimientoStock>((a, b) => supabase.from('movimientos_stock').select('id, prenda_id, cantidad, stock_resultante, motivo, creado_en').eq('prenda_id', params.id).eq('vendedor_id', user.id).order('creado_en', { ascending: false }).order('id', { ascending: false }).range(a, b)),
    supabase.from('pedido_items').select('id, pedidos!inner(vendedor_id, estado)', { count: 'exact', head: true }).eq('prenda_id', params.id).eq('pedidos.vendedor_id', user.id).not('pedidos.estado', 'in', '(entregado,cancelado)'),
    // Vacío si no corrió 0106
    supabase.from('compras_mercaderia_items').select('cantidad, costo_unit_gs, compras_mercaderia!inner(id, fecha, anulada_en, proveedores_tienda(nombre))').eq('prenda_id', params.id),
  ]);
  if (!p) notFound();
  const { plan, comision } = await planDelVendedor(supabase, vendedor);
  if (!plan.inventario) redirect('/vender/inventario');
  const inv = invData as FilaInventario | null;
  const { data: hermanasData } = inv?.modelo_id
    ? await supabase.from('inventario').select('prendas!inner(id, talle, color, stock, estado)').eq('modelo_id', inv.modelo_id).eq('vendedor_id', user.id).neq('prenda_id', p.id).neq('prendas.estado', 'retirada')
    : { data: [] };
  const hermanas = ((hermanasData ?? []) as unknown as { prendas: { id: string; talle: string; color: string; stock: number } }[]).map((x) => x.prendas);
  const compras = ((comprasData ?? []) as unknown as UltimaCompra[]).filter((c) => !c.compras_mercaderia.anulada_en).sort((a, b) => b.compras_mercaderia.fecha.localeCompare(a.compras_mercaderia.fecha));
  const ultima = compras[0];
  const apartado = reservado ?? 0;
  // Lo que salió por ventas menos lo que volvió; lo reservado todavía no se entregó
  const vendido = Math.max(0, -movimientos.filter((m) => ['venta', 'venta_local', 'devolucion'].includes(m.motivo)).reduce((s, m) => s + m.cantidad, 0) - apartado);
  const foto = p.fotos?.[0];
  const bloqueado = p.estado === 'reservada';

  return (
    <div className="contenedor max-w-lg pt-4 md:pt-8">
      <Titulo titulo="Producto" volver="/vender/inventario" />
      <section className="tarjeta p-4" aria-label="Producto">
        <div className="flex items-center gap-3">
          <img src={urlFoto(foto)} alt="" className="h-[72px] w-[72px] shrink-0 rounded-2xl object-cover" />
          <div className="min-w-0 flex-1">
            <h2 className="text-[16px] font-extrabold leading-tight text-tinta">{p.titulo}</h2>
            <p className="text-[13px] text-carbon-500">{textoTalle(p.talle)}{p.color && ` · ${p.color}`}</p>
            <p className="text-[15px] font-extrabold text-violeta">{gs(p.precio_gs)}</p>
          </div>
        </div>
        <dl className="mt-3 grid grid-cols-3 divide-x divide-violeta-100 border-t border-violeta-100 pt-3 text-center">
          {[['Disponible', p.stock], ['Reservado', apartado], ['Vendido', vendido]].map(([t, v]) => (
            <div key={t}><dt className="text-[11.5px] text-carbon-500">{t}</dt><dd className="text-[20px] font-extrabold text-tinta">{v}</dd></div>
          ))}
        </dl>
        <div className="mt-3 flex min-h-[44px] items-center justify-between gap-2 border-t border-violeta-100 pt-3">
          <span className="text-[13px] text-carbon-500">Corregir el stock contado</span>
          <ControlStock key={p.stock} id={p.id} stock={p.stock} bloqueado={bloqueado} />
        </div>
      </section>

      {!foto && <div className="mt-3"><Aviso tipo="info">Todavía no está publicado. Lo podés vender en tu local, y cuando le cargues fotos se ve en Pasamanos.</Aviso></div>}
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Link href={`/vender/prendas/${p.id}`} className={`${foto ? 'btn-secundario' : 'btn-primario'} min-w-0 px-2 text-[13.5px] ${plan.punto_venta ? '' : 'col-span-2'}`}>{foto ? <Pencil className="h-4 w-4 shrink-0" /> : <Camera className="h-4 w-4 shrink-0" />} {foto ? 'Ver publicación' : 'Subir fotos'}</Link>
        {plan.punto_venta && <Link href={`/vender/compras/nueva?producto=${p.id}`} className="btn-secundario min-w-0 px-2 text-[13.5px]"><ShoppingBasket className="h-4 w-4 shrink-0" /> Comprar más</Link>}
      </div>

      {hermanas.length > 0 && (
        <section className="mt-5" aria-labelledby="variantes">
          <h2 id="variantes" className="mb-2 text-[16px] font-extrabold text-tinta">Otros talles y colores</h2>
          <ul className="flex flex-wrap gap-2">
            {hermanas.map((h) => (
              <li key={h.id}><Link href={`/vender/inventario/${h.id}`} className="flex h-11 items-center gap-2 rounded-xl border border-violeta-200 bg-white px-3 text-[13px] font-bold text-tinta">{h.talle}{h.color && ` · ${h.color}`} <span className={h.stock ? 'text-carbon-500' : 'text-error'}>{h.stock}</span></Link></li>
            ))}
          </ul>
        </section>
      )}

      {ultima && (
        <Link href={`/vender/compras/${ultima.compras_mercaderia.id}`} className="tarjeta mt-4 flex items-center gap-3 p-3.5">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-lila text-violeta"><ShoppingBasket className="h-5 w-5" aria-hidden /></span>
          <span className="min-w-0 flex-1">
            <span className="block text-[12px] text-carbon-500">Última compra · {diaMes(ultima.compras_mercaderia.fecha)}</span>
            <b className="block truncate text-[14px] text-tinta">{ultima.compras_mercaderia.proveedores_tienda?.nombre ?? 'Sin proveedor'}</b>
            <span className="block text-[12px] text-carbon-500">{ultima.cantidad} × {gs(ultima.costo_unit_gs)}</span>
          </span>
          <ChevronRight className="h-4 w-4 shrink-0 text-violeta" aria-hidden />
        </Link>
      )}

      <section className="tarjeta mt-4 p-4" aria-labelledby="datos">
        <h2 id="datos" className="mb-3 text-[16px] font-extrabold text-tinta">Costo, precio y códigos</h2>
        <FormInventario id={p.id} comision={comision} bloqueado={bloqueado} inicial={{ sku: inv?.sku ?? '', codigo: inv?.codigo_barras ?? '', costo: inv?.costo_gs ?? 0, precio: p.precio_lista_gs ?? p.precio_gs, minimo: inv?.stock_minimo ?? null }} />
      </section>

      <section className="mt-5" aria-labelledby="historial">
        <h2 id="historial" className="mb-2 text-[16px] font-extrabold text-tinta">Historial</h2>
        <Movimientos movimientos={movimientos.slice(0, HISTORIAL)} />
        {movimientos.length > HISTORIAL && <p className="mt-2 text-[12.5px] text-carbon-500">Se muestran los últimos {HISTORIAL} de {movimientos.length}.</p>}
      </section>
    </div>
  );
}
