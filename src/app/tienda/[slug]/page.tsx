import { notFound, redirect } from 'next/navigation';
import { BadgeCheck, MapPin, Shirt, Star, Tag } from 'lucide-react';
import { leerEscalones, textoEscalones, tieneDescuento, type Escalones } from '@/lib/descuentos';
import { crearClienteServidor } from '@/lib/supabase/server';
import { consultarCatalogo } from '@/lib/consultas';
import type { Tienda } from '@/lib/tipos';
import { GrillaPrendas } from '@/components/TarjetaPrenda';
import { Titulo } from '@/components/ui/Titulo';
import { Vacio } from '@/components/ui/Vacio';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// pasamanos.com.py/tienda/<slug>. Solo existe para tiendas con plan que incluye tienda propia (vista `tiendas`).
async function cargar(slug: string) {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) return null;
  const supabase = crearClienteServidor();
  const s = decodeURIComponent(slug).toLowerCase();
  // Links viejos con el id de la tienda
  const campo = UUID.test(s) ? 'id' : 'slug';
  if (campo === 'slug' && !/^[a-z0-9-]{3,40}$/.test(s)) return null;
  const { data } = await supabase.from('tiendas').select('*').eq(campo, s).maybeSingle();
  return data as Tienda | null;
}

export async function generateMetadata({ params }: { params: { slug: string } }) {
  const t = await cargar(params.slug);
  return t ? { title: t.alias, description: t.descripcion || `Tienda de ${t.alias} en Pasamanos` } : { title: 'Tienda' };
}

export default async function PaginaTienda({ params }: { params: { slug: string } }) {
  const tienda = await cargar(params.slug);
  if (!tienda) notFound();
  if (tienda.slug && params.slug !== tienda.slug) redirect(`/tienda/${tienda.slug}`);
  const prendas = await consultarCatalogo({ vendedor: tienda.id, limite: 200 });
  const destacadas = prendas.filter((p) => p.destacada);
  const resto = prendas.filter((p) => !p.destacada);
  const { data: desc } = await crearClienteServidor().rpc('descuentos_cantidad', { p_vendedores: [tienda.id] });
  const escalones = ((desc ?? []) as Escalones[]).map(leerEscalones)[0];

  return (
    <div className="contenedor pt-4 md:pt-8">
      <Titulo titulo="Tienda" volver="/tiendas" />
      <section className="mb-6 rounded-[28px] bg-violeta p-5 text-white md:p-7">
        <div className="flex items-center gap-4">
          <span className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-lima text-2xl font-extrabold uppercase text-violeta">
            {tienda.alias.trim().charAt(0)}
          </span>
          <div className="min-w-0">
            <h1 className="flex items-center gap-1.5 text-2xl font-extrabold">
              {tienda.alias}
              {tienda.verificada && <BadgeCheck className="h-5 w-5 shrink-0 text-lima" aria-label="Vendedor verificado" />}
            </h1>
            <p className="flex items-center gap-1 text-sm text-white/75">
              <MapPin className="h-3.5 w-3.5" /> {tienda.ciudad} · {tienda.prendas_activas} {tienda.prendas_activas === 1 ? 'producto' : 'productos'}
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {tienda.fundadora && (
                <span className="inline-flex items-center gap-1 rounded-full border border-lima px-2.5 py-1 text-[11px] font-bold text-lima">
                  <Star className="h-3 w-3" /> Tienda Fundadora
                </span>
              )}
              {tienda.premium && <span className="inline-block rounded-full bg-lima px-2.5 py-1 text-[11px] font-bold text-violeta">Tienda destacada</span>}
            </div>
          </div>
        </div>
        {tienda.descripcion && <p className="mt-4 whitespace-pre-line text-sm text-white/85">{tienda.descripcion}</p>}
        {tieneDescuento(escalones) && (
          <p className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-lima px-3 py-1.5 text-[13px] font-bold text-violeta">
            <Tag className="h-4 w-4" /> Llevá más y pagá menos: {textoEscalones(escalones!)} · un solo envío
          </p>
        )}
        <p className="mt-4 text-[12px] text-white/60">Comprás con la protección de Pasamanos: pagás a la plataforma y el vendedor cobra cuando recibís.</p>
      </section>

      {destacadas.length > 0 && (
        <section className="mb-8">
          <h2 className="mb-3 flex items-center gap-1.5 text-lg font-extrabold text-violeta">
            <Star className="h-5 w-5" /> Destacados
          </h2>
          <GrillaPrendas prendas={destacadas} />
        </section>
      )}
      {resto.length ? (
        <>
          {destacadas.length > 0 && <h2 className="mb-3 text-lg font-extrabold text-violeta">Todo</h2>}
          <GrillaPrendas prendas={resto} />
        </>
      ) : !destacadas.length ? (
        <Vacio icono={Shirt} titulo="Esta tienda no tiene productos publicados ahora" texto="Volvé pronto: suben cosas nuevas seguido." />
      ) : null}
    </div>
  );
}
