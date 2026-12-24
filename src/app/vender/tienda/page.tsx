import Link from 'next/link';
import { redirect } from 'next/navigation';
import { headers } from 'next/headers';
import { ExternalLink } from 'lucide-react';
import { requerirSesion } from '@/lib/sesion';
import { planDelVendedor } from '@/lib/planes';
import { Aviso } from '@/components/ui/Aviso';
import { Titulo } from '@/components/ui/Titulo';
import { faltantesTienda } from '@/lib/panelVendedor';
import { FormTienda } from './FormTienda';
import { FotosTienda } from './FotosTienda';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Mi tienda online' };

export default async function MiTienda() {
  const { supabase, user } = await requerirSesion('/vender/tienda');
  const { data: v } = await supabase.from('vendedores').select('*').eq('perfil_id', user.id).maybeSingle();
  if (!v) redirect('/vender');
  const [{ plan }, { data: retiro }] = await Promise.all([
    planDelVendedor(supabase, v),
    supabase.from('vendedores_privado').select('*').eq('perfil_id', user.id).maybeSingle(),
  ]);
  const faltan = faltantesTienda(v, retiro, plan.muestra_tienda);
  const h = headers();
  const base = (process.env.NEXT_PUBLIC_SITE_URL || `https://${h.get('x-forwarded-host') ?? h.get('host') ?? 'pasamanos.com.py'}`).replace(/\/$/, '');

  return (
    <div className="contenedor max-w-2xl pt-4 md:pt-8">
      <Titulo titulo="Mi tienda online" subtitulo={v.alias} volver="/vender" />
      {faltan.length > 0 && (
        <div className="mb-4">
          <Aviso tipo="alerta" titulo="Te falta completar">
            <ul className="space-y-1">
              {faltan.map((f) => (
                <li key={f.texto}><Link href={f.href} className="underline">{f.texto.charAt(0).toUpperCase() + f.texto.slice(1)}</Link></li>
              ))}
            </ul>
          </Aviso>
        </div>
      )}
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
      <div className="mb-4">
        <FotosTienda usuarioId={user.id} alias={v.alias} perfil={v.foto_perfil ?? null} portada={v.foto_portada ?? null} />
      </div>
      <FormTienda base={base} slug={v.slug ?? ''} descripcion={v.descripcion_tienda ?? ''} />
      <Link href="/vender/multiplica" className="tarjeta mt-6 flex items-center justify-between gap-3 p-4 font-bold text-violeta">
        <span>
          Pasamanos Multiplica
          <span className="block text-[13px] font-normal text-carbon-500">Descuentos por llevar varias prendas de tu tienda</span>
        </span>
        <span>→</span>
      </Link>
    </div>
  );
}
