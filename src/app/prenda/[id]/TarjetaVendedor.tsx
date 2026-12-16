import Link from 'next/link';
import { BadgeCheck, ChevronRight, HeartHandshake, MapPin, Star } from 'lucide-react';
import { AvatarTienda } from '@/components/AvatarTienda';
import { SelloClub } from '@/components/SelloClub';
import { NOMBRE_TIENDA_OCULTO } from '@/lib/catalogo';
import { textoEstrellas, textoRespuesta, type Indicadores } from '@/lib/indicadores';

/**
 * Tarjeta del vendedor en la ficha (referencia de Ángel): avatar redondo, nombre con verificado, "Miembro verificado"
 * y debajo dos píldoras con sus números reales (estrellas y ventas, tiempo de respuesta). Lo que no tiene datos no se muestra.
 */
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
  const ventas = ind && ind.ventas > 0 ? `${ind.ventas} ${ind.ventas === 1 ? 'venta' : 'ventas'}` : null;
  const estrellas = ind && ind.estrellas != null && ind.resenas > 0 ? textoEstrellas(ind.estrellas) : null;
  const rapido = ind && ind.respuesta_min != null ? (ind.respuesta_min <= 120 ? 'Responde rápido' : `Responde en ${textoRespuesta(ind.respuesta_min)}`) : null;

  return (
    <Link href={url} className="tarjeta block p-4 transition hover:border-violeta-200">
      <div className="flex items-center gap-3">
        <AvatarTienda alias={nombre} foto={foto} className="h-14 w-14 rounded-full bg-violeta-500 text-xl text-white" />
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1 text-[16px] font-extrabold text-tinta">
            <span className="truncate">{nombre}</span>
            {verificado && <BadgeCheck className="h-5 w-5 shrink-0 fill-ok text-white" aria-label="Vendedor verificado" />}
            {club && <SelloClub chico />}
          </p>
          <p className="flex items-center gap-1 text-[13px] text-carbon-500">
            {verificado ? (
              'Miembro verificado'
            ) : ciudad ? (
              <>
                <MapPin className="h-3.5 w-3.5" /> {ciudad}
              </>
            ) : (
              'Vendedor de Pasamanos'
            )}
          </p>
        </div>
        <ChevronRight className="h-5 w-5 shrink-0 text-tinta" aria-label={alias ? 'Ver tienda' : 'Ver más'} />
      </div>
      {(estrellas || ventas || rapido) && (
        <div className="mt-3 grid grid-cols-2 gap-2 text-[13px] text-tinta">
          {(estrellas || ventas) && (
            <span className="flex items-center justify-center gap-1.5 rounded-full bg-violeta-50 px-3 py-2">
              {estrellas && <Star className="h-4 w-4 fill-violeta text-violeta" />}
              {estrellas && <b>{estrellas}</b>}
              {ventas && <span className={estrellas ? 'text-carbon-500' : ''}>{estrellas ? `(${ventas})` : ventas}</span>}
            </span>
          )}
          {rapido && (
            <span className="flex items-center justify-center gap-1.5 rounded-full bg-violeta-50 px-3 py-2 font-semibold">
              <HeartHandshake className="h-4 w-4 text-violeta" /> {rapido}
            </span>
          )}
        </div>
      )}
    </Link>
  );
}
