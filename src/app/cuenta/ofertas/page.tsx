import Link from 'next/link';
import { BadgePercent } from 'lucide-react';
import { requerirSesion } from '@/lib/sesion';
import { fechaHora, gs } from '@/lib/format';
import { urlFoto } from '@/lib/storage';
import { ESTADOS_OFERTA, estadoOferta, tiempoRestante, type Oferta } from '@/lib/ofertas';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { Titulo } from '@/components/ui/Titulo';
import { Vacio } from '@/components/ui/Vacio';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Mis ofertas' };

type Fila = Oferta & { prendas: { titulo: string; fotos: string[] } | null };

export default async function MisOfertas() {
  const { supabase, user } = await requerirSesion('/cuenta/ofertas');
  const { data } = await supabase
    .from('ofertas')
    .select('*, prendas(titulo, fotos)')
    .eq('comprador_id', user.id)
    .order('creado_en', { ascending: false })
    .limit(100);
  const lista = (data ?? []) as Fila[];

  return (
    <div className="contenedor max-w-3xl pt-4 md:pt-8">
      <Titulo titulo="Mis ofertas" subtitulo="Los precios que propusiste a los vendedores" volver="/cuenta" />
      {!lista.length ? (
        <Vacio
          icono={BadgePercent}
          titulo="Todavía no hiciste ofertas"
          texto="En cada prenda podés tocar “Hacer una oferta” y proponerle un precio al vendedor."
          accion={{ href: '/buscar', label: 'Explorar prendas' }}
        />
      ) : (
        <ul className="space-y-3">
          {lista.map((o) => {
            const estado = estadoOferta(o);
            const e = ESTADOS_OFERTA[estado];
            return (
              <li key={o.id}>
                <Link href={`/prenda/${o.prenda_id}`} className="tarjeta flex items-start gap-3 p-4">
                  <span className="h-16 w-14 shrink-0 overflow-hidden rounded-xl bg-lavanda">
                    <img src={urlFoto(o.prendas?.fotos?.[0])} alt="" className="h-full w-full object-cover" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-bold">{o.prendas?.titulo ?? 'Prenda'}</span>
                    <span className="block text-sm">
                      <b className="text-violeta">{gs(o.monto_gs)}</b>{' '}
                      <span className="text-[12px] text-carbon-500">de {gs(o.precio_publicado_gs)}</span>
                    </span>
                    <span className="block text-[12px] text-carbon-500">
                      {estado === 'aceptada'
                        ? `Comprala antes de ${tiempoRestante(o.vence_en)} →`
                        : estado === 'pendiente'
                          ? `El vendedor tiene ${tiempoRestante(o.vence_en)} para responder`
                          : estado === 'rechazada' && o.motivo_rechazo
                            ? `“${o.motivo_rechazo}”`
                            : fechaHora(o.creado_en)}
                    </span>
                  </span>
                  <Etiqueta tono={e.tono}>{e.nombre}</Etiqueta>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
