import Link from 'next/link';
import { BadgeCheck } from 'lucide-react';
import type { Tienda } from '@/lib/tipos';
import { AvatarTienda } from '@/components/AvatarTienda';
import { Patrocinado } from '@/components/ads/Patrocinado';
import { Impresion } from '@/components/ads/Impresion';
import { urlClic } from '@/lib/anunciosVistos';

/**
 * Tiendas destacadas en formato historias de Instagram: círculo con foto o logo, borde de colores,
 * nombre debajo e insignia solo si la tienda está verificada. Se desliza de costado.
 * (Las historias de 24 h de cada tienda se suman en la próxima etapa.)
 */
export function TiendasHistorias({ tiendas }: { tiendas: Tienda[] }) {
  return (
    <div className="sin-scroll -mx-4 flex gap-4 overflow-x-auto px-4 pb-1 md:mx-0 md:px-0">
      {tiendas.map((t) => (
        <Link
          key={t.id}
          href={t.patrocinada ? urlClic(t.pieza_id, `/tienda/${t.slug || t.id}`) : `/tienda/${t.slug || t.id}`}
          prefetch={t.patrocinada ? false : undefined}
          className="flex w-[78px] shrink-0 flex-col items-center gap-1.5"
        >
          {t.patrocinada && <Impresion pieza={t.pieza_id} campana={t.campana_id} />}
          <span className="rounded-full bg-[conic-gradient(from_200deg,#7543B5,#A18AC1,#9DBB36,#7543B5)] p-[3px]">
            <span className="block rounded-full bg-white p-[2px]">
              <AvatarTienda alias={t.alias} foto={t.foto_perfil} className="h-[66px] w-[66px] rounded-full bg-violeta text-xl text-white" />
            </span>
          </span>
          <span className="flex max-w-full items-center gap-0.5 text-[12px] font-bold text-tinta">
            <span className="truncate">{t.alias}</span>
            {t.verificada && <BadgeCheck className="h-3.5 w-3.5 shrink-0 fill-ok text-white" aria-label="Tienda verificada" />}
          </span>
          {t.patrocinada && <Patrocinado />}
        </Link>
      ))}
    </div>
  );
}
