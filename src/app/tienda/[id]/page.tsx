import { notFound } from 'next/navigation';
import { BadgeCheck, MapPin, Shirt } from 'lucide-react';
import { crearClienteServidor } from '@/lib/supabase/server';
import { consultarCatalogo } from '@/lib/consultas';
import type { Tienda } from '@/lib/tipos';
import { GrillaPrendas } from '@/components/TarjetaPrenda';
import { Titulo } from '@/components/ui/Titulo';
import { Vacio } from '@/components/ui/Vacio';

export const dynamic = 'force-dynamic';

// Solo existe la página de las tiendas con suscripción vigente (vista `tiendas`)
async function cargar(id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id) || !process.env.NEXT_PUBLIC_SUPABASE_URL) return null;
  const supabase = crearClienteServidor();
  const { data } = await supabase.from('tiendas').select('*').eq('id', id).maybeSingle();
  return data as Tienda | null;
}

export async function generateMetadata({ params }: { params: { id: string } }) {
  const t = await cargar(params.id);
  return { title: t ? t.alias : 'Tienda' };
}

export default async function PaginaTienda({ params }: { params: { id: string } }) {
  const tienda = await cargar(params.id);
  if (!tienda) notFound();
  const prendas = await consultarCatalogo({ vendedor: tienda.id, limite: 120 });

  return (
    <div className="contenedor pt-4 md:pt-8">
      <Titulo titulo="Tienda" volver="/tiendas" />
      <section className="mb-6 flex items-center gap-4 rounded-[28px] bg-violeta p-5 text-white md:p-7">
        <span className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-lima text-2xl font-extrabold uppercase text-violeta">
          {tienda.alias.trim().charAt(0)}
        </span>
        <div className="min-w-0">
          <h1 className="flex items-center gap-1.5 text-2xl font-extrabold">
            {tienda.alias}
            {tienda.verificada && <BadgeCheck className="h-5 w-5 shrink-0 text-lima" aria-label="Vendedor verificado" />}
          </h1>
          <p className="flex items-center gap-1 text-sm text-white/75">
            <MapPin className="h-3.5 w-3.5" /> {tienda.ciudad} · {tienda.prendas_activas} {tienda.prendas_activas === 1 ? 'prenda' : 'prendas'}
          </p>
          {tienda.premium && <span className="mt-2 inline-block rounded-full bg-lima px-2.5 py-1 text-[11px] font-bold text-violeta">Tienda destacada</span>}
        </div>
      </section>
      {prendas.length ? (
        <GrillaPrendas prendas={prendas} />
      ) : (
        <Vacio icono={Shirt} titulo="Esta tienda no tiene prendas publicadas ahora" texto="Volvé pronto: suben cosas nuevas seguido." />
      )}
    </div>
  );
}
