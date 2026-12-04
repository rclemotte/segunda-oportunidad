import Link from 'next/link';
import { redirect } from 'next/navigation';
import { FileText, Lock } from 'lucide-react';
import { requerirSesion } from '@/lib/sesion';
import { planDelVendedor } from '@/lib/planes';
import type { DatosFiscales, Talonario } from '@/lib/facturacion';
import { Titulo } from '@/components/ui/Titulo';
import { Vacio } from '@/components/ui/Vacio';
import { Aviso } from '@/components/ui/Aviso';
import { ConfigFacturacion } from './ConfigFacturacion';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Facturación' };

export default async function Facturacion() {
  const { supabase, user } = await requerirSesion('/vender/facturacion');
  const { data: vendedor } = await supabase.from('vendedores').select('plan, plan_vence_en, nombre_casa_central').eq('perfil_id', user.id).maybeSingle();
  if (!vendedor) redirect('/vender');
  const { plan, planes } = await planDelVendedor(supabase, vendedor);

  if (!plan.facturacion) {
    return (
      <div className="contenedor max-w-3xl pt-4 md:pt-8">
        <Titulo titulo="Facturación" volver="/vender" />
        <Vacio
          icono={Lock}
          titulo={`La facturación es parte del plan ${planes.pro.nombre}`}
          texto="Cargá tu timbrado y emití facturas de tus ventas del local con numeración automática, IVA calculado y libro de ventas."
          accion={{ href: '/vender/suscripcion?plan=pro', label: `Ver plan ${planes.pro.nombre}` }}
        />
      </div>
    );
  }

  const [{ data: df }, { data: tal }, { data: sucs }] = await Promise.all([
    supabase.from('datos_fiscales').select('*').eq('vendedor_id', user.id).maybeSingle(),
    supabase.from('talonarios').select('*').eq('vendedor_id', user.id).order('creado_en', { ascending: false }),
    supabase.from('sucursales').select('id, nombre').eq('vendedor_id', user.id).eq('activa', true).order('nombre'),
  ]);

  return (
    <div className="contenedor max-w-4xl pt-4 md:pt-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <Titulo titulo="Facturación" subtitulo="Tus datos fiscales y tus talonarios con timbrado" volver="/vender" />
        <Link href="/vender/facturas" className="btn-secundario h-10 px-4 text-sm"><FileText className="h-4 w-4" /> Facturas y libro de ventas</Link>
      </div>
      <div className="mb-5">
        <Aviso tipo="info">
          Sirve para timbrados de <b>factura preimpresa</b> (te decimos qué número escribir y queda registrada) o de <b>autoimpresor</b> (la imprimís
          desde acá). Si la DNIT ya te designó para <b>factura electrónica (SIFEN)</b>, tus preimpresos dejan de valer: para eso hace falta un
          certificado digital y conectarse con la DNIT, que todavía no está en Pasamanos.
        </Aviso>
      </div>
      <ConfigFacturacion
        datos={(df ?? null) as DatosFiscales | null}
        talonarios={(tal ?? []) as Talonario[]}
        lugares={[{ id: '', nombre: vendedor.nombre_casa_central || 'Casa central' }, ...(sucs ?? [])]}
      />
    </div>
  );
}
