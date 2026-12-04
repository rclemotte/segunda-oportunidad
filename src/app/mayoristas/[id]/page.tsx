import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Download } from 'lucide-react';
import { requerirSesion } from '@/lib/sesion';
import { requerirContrato } from '@/lib/contrato';
import { gs } from '@/lib/format';
import { DEPARTAMENTOS, nombreCategoria } from '@/lib/catalogo';
import { urlFoto } from '@/lib/storage';
import type { ProductoMayorista } from '@/lib/mayoristas';
import { planDelVendedor } from '@/lib/planes';
import { Titulo } from '@/components/ui/Titulo';
import { Galeria } from '@/app/prenda/[id]/Galeria';
import { FormPedido } from './FormPedido';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Producto mayorista' };

export default async function ProductoMayoristaPagina({ params }: { params: { id: string } }) {
  const { supabase, user } = await requerirSesion(`/mayoristas/${params.id}`);
  await requerirContrato(supabase, `/mayoristas/${params.id}`);
  const [{ data }, { data: vendedor }, { data: envio }] = await Promise.all([
    supabase.from('productos_mayoristas').select('*').eq('id', params.id).maybeSingle(),
    supabase.from('vendedores').select('perfil_id, plan, plan_vence_en').eq('perfil_id', user.id).maybeSingle(),
    supabase.from('ajustes').select('valor').eq('clave', 'mayoristas_envio_gs').maybeSingle(),
  ]);
  if (!data) notFound();
  const p = data as ProductoMayorista;
  const { plan } = await planDelVendedor(supabase, vendedor);

  return (
    <div className="contenedor max-w-5xl pt-4 md:pt-8">
      <Titulo titulo="Producto mayorista" volver="/mayoristas" />
      <div className="grid gap-6 md:grid-cols-2">
        <div>
          <Galeria fotos={p.fotos} titulo={p.titulo} />
          <div className="mt-3 flex flex-wrap gap-2">
            {p.fotos.map((f, i) => (
              <a key={f} href={urlFoto(f)} download target="_blank" rel="noreferrer" className="btn-secundario h-9 px-3 text-[13px]">
                <Download className="h-4 w-4" /> Foto {i + 1}
              </a>
            ))}
          </div>
          <p className="mt-1 text-[12px] text-carbon-500">Descargá las fotos para publicarlas en tus redes.</p>
        </div>
        <div className="space-y-4">
          <div>
            <p className="text-[12px] font-bold uppercase text-carbon-500">{nombreCategoria(p.categoria)}</p>
            <h1 className="text-2xl font-extrabold text-violeta">{p.titulo}</h1>
            <p className="mt-1 text-sm text-carbon-500">{p.stock} disponibles{p.talles.length ? ` · talles ${p.talles.join(', ')}` : ''}</p>
          </div>
          <dl className="tarjeta divide-y divide-carbon/5 px-4 text-sm">
            <div className="flex justify-between py-2.5"><dt className="text-carbon-500">Precio mayorista</dt><dd className="font-extrabold text-violeta">{gs(p.precio_mayorista_gs)}</dd></div>
            <div className="flex justify-between py-2.5"><dt className="text-carbon-500">Precio sugerido de venta</dt><dd className="font-bold">{gs(p.precio_sugerido_gs)}</dd></div>
            <div className="flex justify-between py-2.5"><dt className="text-carbon-500">Tu ganancia al precio sugerido</dt><dd className="font-extrabold text-ok">{gs(p.precio_sugerido_gs - p.precio_mayorista_gs)}</dd></div>
          </dl>
          {p.descripcion && <p className="whitespace-pre-line text-[15px]">{p.descripcion}</p>}
          {vendedor && !plan.revende ? (
            <div className="tarjeta p-4 text-sm">
              Revender es parte del plan Profesional (estás en {plan.nombre}).{' '}
              <Link href="/vender/suscripcion" className="font-bold text-violeta underline">Ver planes</Link>
            </div>
          ) : vendedor ? (
            p.activo && p.stock > 0 ? (
              <FormPedido producto={p} envioGs={Number(envio?.valor ?? 5000)} departamentos={DEPARTAMENTOS} />
            ) : (
              <p className="text-sm font-bold text-error">Sin stock por ahora.</p>
            )
          ) : (
            <div className="tarjeta p-4 text-sm">
              Para revender necesitás tu cuenta de vendedor. <Link href="/vender" className="font-bold text-violeta underline">Registrarme</Link>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
