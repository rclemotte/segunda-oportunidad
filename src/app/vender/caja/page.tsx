import Link from 'next/link';
import { redirect } from 'next/navigation';
import { History, Lock, Users } from 'lucide-react';
import { requerirSesion } from '@/lib/sesion';
import { planDelVendedor } from '@/lib/planes';
import { Titulo } from '@/components/ui/Titulo';
import { Vacio } from '@/components/ui/Vacio';
import { PanelCaja } from './PanelCaja';
import { PuntoVenta, type ClientePV, type ProductoPV } from './PuntoVenta';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Punto de venta' };

export default async function Caja() {
  const { supabase, user } = await requerirSesion('/vender/caja');
  const { data: vendedor } = await supabase.from('vendedores').select('plan, plan_vence_en').eq('perfil_id', user.id).maybeSingle();
  if (!vendedor) redirect('/vender');
  const { plan } = await planDelVendedor(supabase, vendedor);

  if (!plan.punto_venta) {
    return (
      <div className="contenedor max-w-3xl pt-4 md:pt-8">
        <Titulo titulo="Punto de venta" volver="/vender" />
        <Vacio
          icono={Lock}
          titulo="El punto de venta es parte del plan Profesional"
          texto="Registrá lo que vendés en tu local, por Instagram o WhatsApp: descuenta stock, lleva la caja y tus clientes, y no paga comisión."
          accion={{ href: '/vender/suscripcion?plan=pro', label: 'Ver plan Profesional' }}
        />
      </div>
    );
  }

  const [{ data: prendas }, { data: inv }, { data: clientes }, { data: turno }] = await Promise.all([
    supabase
      .from('prendas')
      .select('id, titulo, talle, precio_gs, stock, fotos')
      .eq('vendedor_id', user.id)
      .in('estado', ['activa', 'pausada'])
      .gt('stock', 0)
      .order('titulo'),
    supabase.from('inventario').select('prenda_id, sku').eq('vendedor_id', user.id),
    supabase.from('clientes').select('id, nombre, telefono').eq('vendedor_id', user.id).order('nombre'),
    supabase.from('caja_turnos').select('id, abierta_en, monto_inicial_gs').eq('vendedor_id', user.id).is('cerrada_en', null).maybeSingle(),
  ]);

  let esperado = 0;
  const ventasTurno: Record<string, number> = {};
  if (turno) {
    const [{ data: e }, { data: vs }] = await Promise.all([
      supabase.rpc('efectivo_esperado', { p_turno: turno.id }),
      supabase.from('ventas_locales').select('total_gs, medio_pago').eq('turno_id', turno.id).is('anulada_en', null),
    ]);
    esperado = Number(e ?? 0);
    for (const v of vs ?? []) ventasTurno[v.medio_pago] = (ventasTurno[v.medio_pago] ?? 0) + v.total_gs;
  }

  const skus = new Map((inv ?? []).map((i) => [i.prenda_id, i.sku as string]));
  const productos: ProductoPV[] = (prendas ?? []).map((p) => ({
    id: p.id,
    titulo: p.titulo,
    talle: p.talle,
    precio_gs: p.precio_gs,
    stock: p.stock,
    foto: p.fotos?.[0] ?? null,
    sku: skus.get(p.id) ?? '',
  }));

  return (
    <div className="contenedor max-w-6xl pt-4 md:pt-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <Titulo titulo="Punto de venta" subtitulo="Ventas del local, Instagram o WhatsApp · sin comisión" volver="/vender" />
        <div className="flex gap-2">
          <Link href="/vender/caja/ventas" className="btn-secundario h-10 px-4 text-sm"><History className="h-4 w-4" /> Ventas y cierres</Link>
          <Link href="/vender/clientes" className="btn-secundario h-10 px-4 text-sm"><Users className="h-4 w-4" /> Clientes</Link>
        </div>
      </div>
      <div className="mb-4">
        <PanelCaja turno={turno} esperado={esperado} ventasTurno={ventasTurno} />
      </div>
      <PuntoVenta productos={productos} clientes={(clientes ?? []) as ClientePV[]} />
    </div>
  );
}
