import { Store } from 'lucide-react';
import { requerirSesion } from '@/lib/sesion';
import { Titulo } from '@/components/ui/Titulo';
import { Vacio } from '@/components/ui/Vacio';
import { Aviso } from '@/components/ui/Aviso';
import { GrillaTiendas } from '@/components/TarjetaTienda';
import type { Tienda } from '@/lib/tipos';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Tiendas que sigo' };

/** Tiendas que sigue el usuario (0074). Le llega un aviso cuando suben productos o historias nuevas. */
export default async function TiendasQueSigo() {
  const { supabase, user } = await requerirSesion('/cuenta/tiendas');
  const { data: segs, error } = await supabase.from('tienda_seguidores').select('vendedor_id').eq('usuario_id', user.id).order('creado_en', { ascending: false });
  const ids = ((segs ?? []) as { vendedor_id: string }[]).map((s) => s.vendedor_id);
  const { data } = ids.length ? await supabase.from('tiendas').select('*').in('id', ids) : { data: [] };
  const orden = new Map(ids.map((id, i) => [id, i]));
  const tiendas = ((data ?? []) as Tienda[]).sort((a, b) => (orden.get(a.id) ?? 0) - (orden.get(b.id) ?? 0));

  return (
    <div className="contenedor max-w-4xl pt-4 md:pt-8">
      <Titulo titulo="Tiendas que sigo" subtitulo="Te avisamos cuando suben productos o historias nuevas" volver="/cuenta" />
      {error ? (
        <Aviso tipo="alerta">Esta sección todavía no está disponible.</Aviso>
      ) : tiendas.length ? (
        <GrillaTiendas tiendas={tiendas} />
      ) : (
        <Vacio
          icono={Store}
          titulo="Todavía no seguís ninguna tienda"
          texto="Entrá a una tienda y tocá Seguir: te avisamos cuando suba cosas nuevas."
          accion={{ href: '/tiendas', label: 'Ver tiendas' }}
        />
      )}
    </div>
  );
}
