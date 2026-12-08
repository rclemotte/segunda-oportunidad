import Link from 'next/link';
import { redirect } from 'next/navigation';
import { headers } from 'next/headers';
import { ExternalLink } from 'lucide-react';
import { requerirSesion } from '@/lib/sesion';
import { planDelVendedor } from '@/lib/planes';
import { Aviso } from '@/components/ui/Aviso';
import { Titulo } from '@/components/ui/Titulo';
import { FormTienda } from './FormTienda';
import { FormDescuento } from './FormDescuento';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Mi tienda online' };

export default async function MiTienda() {
  const { supabase, user } = await requerirSesion('/vender/tienda');
  const { data: v } = await supabase.from('vendedores').select('*').eq('perfil_id', user.id).maybeSingle();
  if (!v) redirect('/vender');
  const { plan, comision } = await planDelVendedor(supabase, v);
  const h = headers();
  const base = (process.env.NEXT_PUBLIC_SITE_URL || `https://${h.get('x-forwarded-host') ?? h.get('host') ?? 'pasamanos.com.py'}`).replace(/\/$/, '');

  return (
    <div className="contenedor max-w-2xl pt-4 md:pt-8">
      <Titulo titulo="Mi tienda online" subtitulo={v.alias} volver="/vender" />
      <div className="mb-4">
        {plan.muestra_tienda ? (
          <Aviso tipo="ok">
            Tu tienda está publicada.{' '}
            <Link href={`/tienda/${v.slug}`} className="inline-flex items-center gap-1 font-bold underline">
              Verla <ExternalLink className="h-3.5 w-3.5" />
            </Link>
          </Aviso>
        ) : (
          <Aviso tipo="info">
            Con el plan Ocasional tus productos salen como “Vendedor de Pasamanos” y la tienda no se ve. Desde el plan Habitual tenés tu
            página propia con este link. <Link href="/vender/suscripcion" className="font-bold underline">Ver planes</Link>
          </Aviso>
        )}
      </div>
      <FormTienda base={base} slug={v.slug ?? ''} descripcion={v.descripcion_tienda ?? ''} />
      <div className="mt-6">
        {plan.descuento_cantidad ? (
          <FormDescuento pct2={Number(v.descuento_2_pct ?? 0)} pct3={Number(v.descuento_3_pct ?? 0)} pct4={Number(v.descuento_4_pct ?? 0)} comision={comision} />
        ) : (
          <Aviso tipo="info">
            Con tu plan no podés ofrecer descuento por llevar varias prendas. <Link href="/vender/suscripcion" className="font-bold underline">Ver planes</Link>
          </Aviso>
        )}
      </div>
    </div>
  );
}
