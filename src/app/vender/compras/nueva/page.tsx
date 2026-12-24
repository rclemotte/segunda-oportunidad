import { redirect } from 'next/navigation';
import { sesionCompras, type Proveedor } from '@/lib/compras';
import { traerTodas } from '@/lib/panelVendedor';
import { Titulo } from '@/components/ui/Titulo';
import { RegistrarCompra, type ProductoCompra } from './RegistrarCompra';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Registrar compra' };

type Prenda = { id: string; titulo: string; talle: string; color: string | null; precio_gs: number; precio_lista_gs: number | null; stock: number; fotos: string[] | null };

export default async function NuevaCompra({ searchParams }: { searchParams: { producto?: string } }) {
  const { supabase, user, incluido } = await sesionCompras('/vender/compras/nueva');
  // La explicación del plan está en Compras
  if (!incluido) redirect('/vender/compras');
  const [prendas, inv, proveedores, { data: turno }] = await Promise.all([
    traerTodas<Prenda>((a, b) =>
      supabase.from('prendas').select('id, titulo, talle, color, precio_gs, precio_lista_gs, stock, fotos').eq('vendedor_id', user.id).neq('estado', 'retirada').order('titulo').order('id').range(a, b),
    ),
    traerTodas<{ prenda_id: string; sku: string; codigo_barras?: string; costo_gs: number | null }>((a, b) => supabase.from('inventario').select('*').eq('vendedor_id', user.id).order('prenda_id').range(a, b)),
    traerTodas<Proveedor>((a, b) => supabase.from('proveedores_tienda').select('id, nombre, telefono, ruc, notas').eq('vendedor_id', user.id).order('nombre').order('id').range(a, b)),
    supabase.from('caja_turnos').select('id').eq('vendedor_id', user.id).is('cerrada_en', null).maybeSingle(),
  ]);
  const porPrenda = new Map(inv.map((i) => [i.prenda_id, i]));
  const productos: ProductoCompra[] = prendas.map((p) => {
    const i = porPrenda.get(p.id);
    return { id: p.id, titulo: p.titulo, talle: p.talle, color: p.color ?? '', stock: p.stock, foto: p.fotos?.[0] ?? null, precio: p.precio_lista_gs ?? p.precio_gs, costo: i?.costo_gs ?? 0, sku: i?.sku ?? '', codigo: i?.codigo_barras ?? '' };
  });
  return (
    <div className="contenedor max-w-lg pt-4 md:pt-8">
      <Titulo titulo="Registrar compra" subtitulo="Suma stock y calcula tu margen" volver="/vender/compras" />
      <RegistrarCompra productos={productos} proveedores={proveedores} cajaAbierta={!!turno} productoInicial={searchParams.producto} />
    </div>
  );
}
