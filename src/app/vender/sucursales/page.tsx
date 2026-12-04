import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Lock } from 'lucide-react';
import { requerirSesion } from '@/lib/sesion';
import { planDelVendedor } from '@/lib/planes';
import { Titulo } from '@/components/ui/Titulo';
import { Vacio } from '@/components/ui/Vacio';
import { GestionSucursales, type ProductoStock, type Sucursal } from './GestionSucursales';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Sucursales' };

export default async function Sucursales() {
  const { supabase, user } = await requerirSesion('/vender/sucursales');
  const { data: vendedor } = await supabase
    .from('vendedores')
    .select('plan, plan_vence_en, nombre_casa_central')
    .eq('perfil_id', user.id)
    .maybeSingle();
  if (!vendedor) redirect('/vender');
  const { plan, planes } = await planDelVendedor(supabase, vendedor);

  if (plan.max_sucursales < 1) {
    return (
      <div className="contenedor max-w-3xl pt-4 md:pt-8">
        <Titulo titulo="Sucursales" volver="/vender" />
        <Vacio
          icono={Lock}
          titulo={`Las sucursales son parte del plan ${planes.pro.nombre}`}
          texto="Cargá tus locales, repartí la mercadería entre ellos y llevá una caja por sucursal."
          accion={{ href: '/vender/suscripcion?plan=pro', label: `Ver plan ${planes.pro.nombre}` }}
        />
      </div>
    );
  }

  const [{ data: sucs }, { data: prendas }] = await Promise.all([
    supabase.from('sucursales').select('id, nombre, direccion, ciudad, telefono, activa').eq('vendedor_id', user.id).order('creado_en'),
    supabase
      .from('prendas')
      .select('id, titulo, talle, stock, stock_sucursales(sucursal_id, cantidad)')
      .eq('vendedor_id', user.id)
      .in('estado', ['activa', 'pausada'])
      .gt('stock', 0)
      .order('titulo')
      .limit(1000),
  ]);

  const productos: ProductoStock[] = (prendas ?? []).map((p) => ({
    id: p.id,
    titulo: p.titulo,
    talle: p.talle,
    stock: p.stock,
    reparto: Object.fromEntries(((p.stock_sucursales ?? []) as { sucursal_id: string; cantidad: number }[]).map((r) => [r.sucursal_id, r.cantidad])),
  }));

  return (
    <div className="contenedor max-w-5xl pt-4 md:pt-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <Titulo titulo="Sucursales" subtitulo={`Tu plan permite ${plan.max_sucursales} además de la casa central`} volver="/vender" />
        <Link href="/vender/caja" className="btn-secundario h-10 px-4 text-sm">Ir al punto de venta</Link>
      </div>
      <GestionSucursales
        casaCentral={vendedor.nombre_casa_central || 'Casa central'}
        sucursales={(sucs ?? []) as Sucursal[]}
        productos={productos}
        maximo={plan.max_sucursales}
      />
    </div>
  );
}
