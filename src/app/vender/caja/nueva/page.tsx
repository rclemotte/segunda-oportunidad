import { redirect } from 'next/navigation';
import { requerirSesion } from '@/lib/sesion';
import { planDelVendedor } from '@/lib/planes';
import { traerTodas } from '@/lib/panelVendedor';
import { Titulo } from '@/components/ui/Titulo';
import { RegistrarVenta, type ClientePV, type ProductoPV } from './RegistrarVenta';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Registrar venta' };

type Prenda = { id: string; titulo: string; talle: string; precio_gs: number; stock: number; fotos: string[] | null };

export default async function NuevaVenta({ searchParams }: { searchParams: { cliente?: string } }) {
  const { supabase, user } = await requerirSesion('/vender/caja/nueva');
  const { data: vendedor } = await supabase.from('vendedores').select('plan, plan_vence_en').eq('perfil_id', user.id).maybeSingle();
  if (!vendedor) redirect('/vender');
  const { plan } = await planDelVendedor(supabase, vendedor);
  // La explicación del plan está en Caja
  if (!plan.punto_venta) redirect('/vender/caja');

  const [prendas, inv, clientes, { data: empleados }] = await Promise.all([
    traerTodas<Prenda>((a, b) =>
      supabase.from('prendas').select('id, titulo, talle, precio_gs, stock, fotos').eq('vendedor_id', user.id).in('estado', ['activa', 'pausada']).gt('stock', 0).order('titulo').order('id').range(a, b),
    ),
    traerTodas<{ prenda_id: string; sku: string; codigo_barras?: string }>((a, b) => supabase.from('inventario').select('*').eq('vendedor_id', user.id).order('prenda_id').range(a, b)),
    traerTodas<ClientePV>((a, b) => supabase.from('clientes').select('id, nombre, telefono').eq('vendedor_id', user.id).order('nombre').order('id').range(a, b)),
    // Vacío si no corrió 0107
    supabase.from('empleados_tienda').select('id, nombre').eq('vendedor_id', user.id).eq('activo', true).order('nombre'),
  ]);
  const skus = new Map(inv.map((i) => [i.prenda_id, i]));
  const productos: ProductoPV[] = prendas.map(({ fotos, ...p }) => ({ ...p, foto: fotos?.[0] ?? null, sku: skus.get(p.id)?.sku ?? '', codigo: skus.get(p.id)?.codigo_barras ?? '' }));

  return (
    <div className="contenedor max-w-lg pt-4 md:pt-8">
      <Titulo titulo="Registrar venta" subtitulo="Venta en cualquier canal" volver="/vender" />
      <RegistrarVenta productos={productos} clientes={clientes} clienteInicial={searchParams.cliente} empleados={empleados ?? []} />
    </div>
  );
}
