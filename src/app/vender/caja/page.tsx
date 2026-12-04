import Link from 'next/link';
import { redirect } from 'next/navigation';
import { History, Lock, Store, Users } from 'lucide-react';
import { requerirSesion } from '@/lib/sesion';
import { planDelVendedor } from '@/lib/planes';
import { Titulo } from '@/components/ui/Titulo';
import { Vacio } from '@/components/ui/Vacio';
import { PanelCaja } from './PanelCaja';
import { PuntoVenta, type ClientePV, type ProductoPV } from './PuntoVenta';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Punto de venta' };

export default async function Caja({ searchParams }: { searchParams: { sucursal?: string } }) {
  const { supabase, user } = await requerirSesion('/vender/caja');
  const { data: vendedor } = await supabase.from('vendedores').select('plan, plan_vence_en, nombre_casa_central').eq('perfil_id', user.id).maybeSingle();
  if (!vendedor) redirect('/vender');
  const { plan } = await planDelVendedor(supabase, vendedor);

  if (!plan.punto_venta) {
    return (
      <div className="contenedor max-w-3xl pt-4 md:pt-8">
        <Titulo titulo="Punto de venta" volver="/vender" />
        <Vacio
          icono={Lock}
          titulo="El punto de venta es parte del plan Premium"
          texto="Registrá lo que vendés en tu local, por Instagram o WhatsApp: descuenta stock, lleva la caja y tus clientes, y no paga comisión."
          accion={{ href: '/vender/suscripcion?plan=pro', label: 'Ver plan Premium' }}
        />
      </div>
    );
  }

  const { data: sucs } = await supabase.from('sucursales').select('id, nombre').eq('vendedor_id', user.id).eq('activa', true).order('nombre');
  const sucursales = sucs ?? [];
  const sucursal = sucursales.find((x) => x.id === searchParams.sucursal) ?? null;
  const sucursalId = sucursal?.id ?? null;

  const turnoQ = supabase.from('caja_turnos').select('id, abierta_en, monto_inicial_gs').eq('vendedor_id', user.id).is('cerrada_en', null);
  const [{ data: prendas }, { data: inv }, { data: clientes }, { data: turno }, { data: repartido }] = await Promise.all([
    supabase
      .from('prendas')
      .select('id, titulo, talle, precio_gs, stock, fotos')
      .eq('vendedor_id', user.id)
      .in('estado', ['activa', 'pausada'])
      .gt('stock', 0)
      .order('titulo'),
    supabase.from('inventario').select('prenda_id, sku').eq('vendedor_id', user.id),
    supabase.from('clientes').select('id, nombre, telefono').eq('vendedor_id', user.id).order('nombre'),
    (sucursalId ? turnoQ.eq('sucursal_id', sucursalId) : turnoQ.is('sucursal_id', null)).maybeSingle(),
    sucursales.length
      ? supabase.from('stock_sucursales').select('prenda_id, sucursal_id, cantidad').in('sucursal_id', sucursales.map((x) => x.id))
      : Promise.resolve({ data: [] as { prenda_id: string; sucursal_id: string; cantidad: number }[] }),
  ]);

  // Stock en el lugar elegido: en una sucursal, lo suyo; en la central, el total menos lo repartido
  const enSucursal = new Map<string, number>();
  const repartidoTotal = new Map<string, number>();
  for (const r of repartido ?? []) {
    repartidoTotal.set(r.prenda_id, (repartidoTotal.get(r.prenda_id) ?? 0) + r.cantidad);
    if (r.sucursal_id === sucursalId) enSucursal.set(r.prenda_id, r.cantidad);
  }
  const stockAca = (id: string, total: number) => (sucursalId ? enSucursal.get(id) ?? 0 : total - (repartidoTotal.get(id) ?? 0));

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
  const productos: ProductoPV[] = (prendas ?? [])
    .map((p) => ({
      id: p.id,
      titulo: p.titulo,
      talle: p.talle,
      precio_gs: p.precio_gs,
      stock: stockAca(p.id, p.stock),
      foto: p.fotos?.[0] ?? null,
      sku: skus.get(p.id) ?? '',
    }))
    .filter((p) => p.stock > 0);
  const casaCentral = vendedor.nombre_casa_central || 'Casa central';

  return (
    <div className="contenedor max-w-6xl pt-4 md:pt-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <Titulo titulo="Punto de venta" subtitulo="Ventas del local, Instagram o WhatsApp · sin comisión" volver="/vender" />
        <div className="flex gap-2">
          <Link href="/vender/caja/ventas" className="btn-secundario h-10 px-4 text-sm"><History className="h-4 w-4" /> Ventas y cierres</Link>
          <Link href="/vender/clientes" className="btn-secundario h-10 px-4 text-sm"><Users className="h-4 w-4" /> Clientes</Link>
        </div>
      </div>
      {sucursales.length > 0 && (
        <div className="sin-scroll -mx-4 mb-3 flex gap-2 overflow-x-auto px-4">
          <Link href="/vender/caja" className={`chip shrink-0 ${!sucursalId ? 'chip-activo' : ''}`}><Store className="h-4 w-4" /> {casaCentral}</Link>
          {sucursales.map((x) => (
            <Link key={x.id} href={`/vender/caja?sucursal=${x.id}`} className={`chip shrink-0 ${sucursalId === x.id ? 'chip-activo' : ''}`}>{x.nombre}</Link>
          ))}
        </div>
      )}
      <div className="mb-4">
        <PanelCaja key={sucursalId ?? 'central'} turno={turno} esperado={esperado} ventasTurno={ventasTurno} sucursalId={sucursalId} />
      </div>
      <PuntoVenta key={sucursalId ?? 'central'} productos={productos} clientes={(clientes ?? []) as ClientePV[]} sucursalId={sucursalId} />
    </div>
  );
}
