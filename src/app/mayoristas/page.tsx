import Link from 'next/link';
import { Package, PackageCheck, Truck, Wallet } from 'lucide-react';
import { obtenerSesion } from '@/lib/sesion';
import { gs } from '@/lib/format';
import { CATEGORIAS, nombreCategoria } from '@/lib/catalogo';
import { urlFoto } from '@/lib/storage';
import type { ProductoMayorista } from '@/lib/mayoristas';
import { planDelVendedor } from '@/lib/planes';
import { Titulo } from '@/components/ui/Titulo';
import { Vacio } from '@/components/ui/Vacio';
import { servirAnuncios } from '@/lib/anuncios';
import { ProveedoresPatrocinados } from '@/components/ads/ProveedoresPatrocinados';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Mayoristas · vendé sin stock' };

export default async function Mayoristas({ searchParams }: { searchParams: { categoria?: string } }) {
  const { supabase, user } = await obtenerSesion();

  const pasos = [
    { i: Package, t: 'Elegí un producto', d: 'Lo publicás en tu Instagram, WhatsApp o estados con tus fotos o las nuestras.' },
    { i: Wallet, t: 'Poné tu precio', d: 'Vos decidís el precio de venta. Tu ganancia es la diferencia con el precio mayorista.' },
    { i: Truck, t: 'Nosotros entregamos y cobramos', d: 'Cargás los datos de tu cliente; Pasamanos lo lleva y cobra contra entrega.' },
    { i: PackageCheck, t: 'Cobrás tu ganancia', d: 'Cuando se entrega, tu ganancia pasa a tu saldo y te la transferimos.' },
  ];

  const intro = (
    <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {pasos.map(({ i: Icono, t, d }) => (
        <div key={t} className="tarjeta p-4 text-sm">
          <Icono className="h-6 w-6 text-violeta" />
          <p className="mt-2 font-bold text-violeta">{t}</p>
          <p className="text-carbon-500">{d}</p>
        </div>
      ))}
    </div>
  );

  if (!user) {
    return (
      <div className="contenedor max-w-5xl pt-4 md:pt-8">
        <Titulo titulo="Mayoristas" subtitulo="Revendé sin comprar stock" />
        {intro}
        <Vacio icono={Package} titulo="Ingresá para ver el catálogo mayorista" accion={{ href: '/ingresar?next=/mayoristas', label: 'Ingresar' }} />
      </div>
    );
  }

  const [{ data: vendedor }, { data }, proveedoresAds] = await Promise.all([
    supabase.from('vendedores').select('perfil_id, plan, plan_vence_en').eq('perfil_id', user.id).maybeSingle(),
    (() => {
      let q = supabase.from('productos_mayoristas').select('*').eq('activo', true).gt('stock', 0);
      if (searchParams.categoria) q = q.eq('categoria', searchParams.categoria);
      return q.order('creado_en', { ascending: false }).limit(200);
    })(),
    // Pasamanos Ads (0065): proveedores destacados
    servirAnuncios('mayorista', { canal: 'mayorista', categoria: searchParams.categoria, limite: 3 }),
  ]);
  const productos = (data ?? []) as ProductoMayorista[];
  const { plan } = await planDelVendedor(supabase, vendedor);

  return (
    <div className="contenedor max-w-6xl pt-4 md:pt-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <Titulo titulo="Mayoristas" subtitulo="Revendé sin comprar stock: nosotros entregamos y cobramos" />
        <div className="flex flex-wrap gap-2">
          <Link href="/mayoristas/calculadora" className="btn-secundario h-10 px-4 text-sm">Calculadora de margen</Link>
          {vendedor && <Link href="/mayoristas/pedidos" className="btn-secundario h-10 px-4 text-sm">Mis pedidos y ganancias</Link>}
        </div>
      </div>
      {intro}
      {!vendedor && (
        <div className="tarjeta mb-6 flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
          <p>Para revender necesitás tu cuenta de vendedor (te pedimos cédula y la cuenta donde te pagamos las ganancias).</p>
          <Link href="/vender" className="btn-acento h-10 px-4">Registrarme</Link>
        </div>
      )}
      {vendedor && !plan.revende && (
        <div className="tarjeta mb-6 flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
          <p>Revender productos de Mayoristas es parte del plan Profesional. Estás en el plan {plan.nombre}.</p>
          <Link href="/vender/suscripcion" className="btn-acento h-10 px-4">Ver planes</Link>
        </div>
      )}

      <ProveedoresPatrocinados items={proveedoresAds.items} />

      <Link href="/mayoristas/lotes" className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-degrade-violeta p-5 text-white">
        <span>
          <span className="block text-lg font-extrabold">Lotes y liquidaciones</span>
          <span className="text-sm text-white/80">Stock por mayor de importadores: lote completo, microlotes, surtidos o eligiendo prendas.</span>
        </span>
        <span className="btn-acento h-10 px-4 text-sm">Ver lotes</span>
      </Link>

      <div className="sin-scroll -mx-4 mb-4 flex gap-2 overflow-x-auto px-4">
        <Link href="/mayoristas" className={`chip shrink-0 ${!searchParams.categoria ? 'chip-activo' : ''}`}>Todo</Link>
        {CATEGORIAS.map((c) => (
          <Link key={c.slug} href={`/mayoristas?categoria=${c.slug}`} className={`chip shrink-0 ${searchParams.categoria === c.slug ? 'chip-activo' : ''}`}>{c.nombre}</Link>
        ))}
      </div>

      {productos.length ? (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
          {productos.map((p) => (
            <Link key={p.id} href={`/mayoristas/${p.id}`} className="group block">
              <div className="aspect-[4/5] overflow-hidden rounded-2xl bg-lavanda">
                <img src={urlFoto(p.fotos[0])} alt={p.titulo} loading="lazy" className="h-full w-full object-cover transition group-hover:scale-[1.03]" />
              </div>
              <div className="px-1 pt-2">
                <p className="truncate text-[14px] font-bold">{p.titulo}</p>
                <p className="text-[12px] text-carbon-500">{nombreCategoria(p.categoria)} · {p.stock} disp.</p>
                <p className="text-[13px]">
                  Mayorista <b className="text-violeta">{gs(p.precio_mayorista_gs)}</b>
                </p>
                <p className="text-[12px] font-bold text-ok">Ganás {gs(p.precio_sugerido_gs - p.precio_mayorista_gs)} al precio sugerido</p>
              </div>
            </Link>
          ))}
        </div>
      ) : (
        <Vacio icono={Package} titulo="Todavía no hay productos en esta categoría" texto="Estamos sumando mercadería. Volvé pronto." />
      )}
    </div>
  );
}
