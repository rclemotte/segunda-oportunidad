import Link from 'next/link';
import { BadgeCheck, ChevronRight, Clock, MapPin, ShoppingBag, Star } from 'lucide-react';
import { AvatarTienda } from '@/components/AvatarTienda';
import { SelloClub } from '@/components/SelloClub';
import { NOMBRE_TIENDA_OCULTO } from '@/lib/catalogo';
import { textoEstrellas, textoRespuesta, type Indicadores } from '@/lib/indicadores';

/** Tarjeta del vendedor en la ficha (rediseño 2.0): foto, verificado y sus números reales. Lo que no tiene datos no se muestra. */
export function TarjetaVendedor({
  alias,
  foto,
  ciudad,
  verificado,
  club,
  url,
  ind,
}: {
  alias: string | null | undefined;
  foto?: string | null;
  ciudad?: string;
  verificado?: boolean;
  club?: boolean;
  url: string;
  ind?: Indicadores;
}) {
  const nombre = alias || NOMBRE_TIENDA_OCULTO;
  const datos = [
    ind && ind.estrellas != null && ind.resenas > 0
      ? { i: <Star className="h-4 w-4 fill-amber-400 text-amber-400" />, t: <><b className="text-tinta">{textoEstrellas(ind.estrellas)}</b> ({ind.resenas} {ind.resenas === 1 ? 'reseña' : 'reseñas'})</> }
      : null,
    ind && ind.ventas > 0 ? { i: <ShoppingBag className="h-4 w-4 text-violeta" />, t: <><b className="text-tinta">{ind.ventas}</b> {ind.ventas === 1 ? 'venta' : 'ventas'}</> } : null,
    ind && ind.respuesta_min != null ? { i: <Clock className="h-4 w-4 text-violeta" />, t: <>Responde en <b className="text-tinta">{textoRespuesta(ind.respuesta_min)}</b></> } : null,
  ].filter(Boolean) as { i: React.ReactNode; t: React.ReactNode }[];

  return (
    <Link href={url} className="tarjeta block p-4 transition hover:border-violeta-200">
      <div className="flex items-center gap-3">
        <AvatarTienda alias={nombre} foto={foto} className="h-14 w-14 rounded-full border-2 border-lila bg-violeta text-xl text-white" />
        <div className="min-w-0 flex-1">
          <p className="text-[12px] text-carbon-500">Vendido por</p>
          <p className="flex items-center gap-1 font-extrabold text-tinta">
            <span className="truncate">{nombre}</span>
            {verificado && <BadgeCheck className="h-[18px] w-[18px] shrink-0 fill-ok text-white" aria-label="Vendedor verificado" />}
            {club && <SelloClub chico />}
          </p>
          {ciudad && (
            <p className="flex items-center gap-1 text-[12px] text-carbon-500">
              <MapPin className="h-3.5 w-3.5" /> {ciudad}
              {verificado && <span className="ml-1 font-semibold text-ok">· Verificado</span>}
            </p>
          )}
        </div>
        <span className="flex shrink-0 items-center text-[13px] font-bold text-violeta">
          {alias ? 'Ver tienda' : 'Ver más'} <ChevronRight className="h-4 w-4" />
        </span>
      </div>
      {datos.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 border-t border-carbon/5 pt-3 text-[13px] text-carbon-500">
          {datos.map((d, k) => (
            <span key={k} className="inline-flex items-center gap-1.5">
              {d.i} {d.t}
            </span>
          ))}
        </div>
      )}
    </Link>
  );
}
