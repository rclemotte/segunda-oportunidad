import { redirect } from 'next/navigation';
import { cargarClientes } from '@/lib/clientes';
import { sesionCompras } from '@/lib/compras';
import { Titulo } from '@/components/ui/Titulo';
import { Promocion } from './Promocion';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Mandar promoción' };

export default async function MandarPromocion() {
  const { supabase, user, vendedor, incluido } = await sesionCompras('/vender/clientes');
  if (!incluido) redirect('/vender/clientes');
  const [clientes, { data: v }] = await Promise.all([cargarClientes(supabase), supabase.from('vendedores').select('slug').eq('perfil_id', user.id).maybeSingle()]);
  if (!clientes) redirect('/vender/clientes');
  const sitio = (process.env.NEXT_PUBLIC_SITE_URL || 'https://www.pasamanos.com.py').replace(/\/$/, '');
  const alcanzables = clientes.filter((c) => c.acepta_promos && c.telefono);
  return (
    <div className="contenedor max-w-lg pt-4 md:pt-8">
      <Titulo titulo="Mandar promoción" subtitulo="Por WhatsApp, a cada cliente" volver="/vender/clientes" />
      <Promocion clientes={alcanzables} fuera={clientes.length - alcanzables.length} tienda={vendedor.alias} enlace={v?.slug ? `${sitio}/tienda/${v.slug}` : ''} />
    </div>
  );
}
