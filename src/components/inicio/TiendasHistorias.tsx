'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { BadgeCheck } from 'lucide-react';
import type { Tienda } from '@/lib/tipos';
import { AvatarTienda } from '@/components/AvatarTienda';
import { Patrocinado } from '@/components/ads/Patrocinado';
import { Impresion } from '@/components/ads/Impresion';
import { urlClic } from '@/lib/anunciosVistos';
import { historiasVistas, type GrupoHistorias } from '@/lib/historias';
import { VisorHistorias } from '@/components/historias/VisorHistorias';

const ARO_NUEVO = 'bg-[conic-gradient(from_200deg,#6F1DBE,#A56BE0,#C6F30F,#6F1DBE)]';
const ARO_VISTO = 'bg-carbon-300';
const ARO_TIENDA = 'bg-lila-600';

function Circulo({ aro, alias, foto, verificada, titulo }: { aro: string; alias: string; foto?: string | null; verificada?: boolean; titulo?: string }) {
  return (
    <>
      <span className={`rounded-full p-[3px] ${aro}`}>
        <span className="block rounded-full bg-white p-[2px]">
          <AvatarTienda alias={alias} foto={foto} className="h-[66px] w-[66px] rounded-full bg-violeta text-xl text-white" />
        </span>
      </span>
      <span className="flex max-w-full items-center gap-0.5 text-[12px] font-bold text-tinta">
        <span className="truncate">{titulo ?? alias}</span>
        {!titulo && verificada && <BadgeCheck className="h-3.5 w-3.5 shrink-0 fill-ok text-white" aria-label="Tienda verificada" />}
      </span>
    </>
  );
}

/**
 * Historias de tiendas estilo Instagram (0072). Primero las tiendas con historias de las últimas 24 h: aro de colores si hay
 * alguna sin ver, gris si ya se vieron todas; al tocar se abre el visor. Después, las tiendas destacadas sin historias, que
 * llevan a su página. Se usa en el inicio y, con una categoría por círculo, en la página de cada tienda.
 */
export function TiendasHistorias({ tiendas = [], grupos = [] }: { tiendas?: Tienda[]; grupos?: GrupoHistorias[] }) {
  const [vistas, setVistas] = useState<Set<string>>(new Set());
  const [abierto, setAbierto] = useState<number | null>(null);
  useEffect(() => setVistas(historiasVistas()), []);

  // Las que tienen algo sin ver van primero (como Instagram)
  const conNuevas = (g: GrupoHistorias) => g.historias.some((h) => !vistas.has(h.id));
  const orden = grupos.map((g, k) => ({ g, k })).sort((a, b) => Number(conNuevas(b.g)) - Number(conNuevas(a.g)) || a.k - b.k);
  const lista = orden.map((x) => x.g);
  const conHistorias = new Set(grupos.map((g) => g.tienda.id));
  const sinHistorias = tiendas.filter((t) => !conHistorias.has(t.id));

  return (
    <>
      <div className="sin-scroll -mx-4 flex gap-4 overflow-x-auto px-4 pb-1 md:mx-0 md:px-0">
        {lista.map((g, k) => (
          <button key={g.clave ?? g.tienda.id} type="button" onClick={() => setAbierto(k)} className="flex w-[78px] shrink-0 flex-col items-center gap-1.5">
            <Circulo
              aro={conNuevas(g) ? ARO_NUEVO : ARO_VISTO}
              alias={g.tienda.alias}
              // En la página de la tienda, cada categoría muestra su primera foto
              foto={g.titulo ? g.historias[0]?.foto : g.tienda.foto_perfil}
              verificada={g.tienda.verificada}
              titulo={g.titulo}
            />
          </button>
        ))}
        {sinHistorias.map((t) => (
          <Link
            key={t.id}
            href={t.patrocinada ? urlClic(t.pieza_id, `/tienda/${t.slug || t.id}`) : `/tienda/${t.slug || t.id}`}
            prefetch={t.patrocinada ? false : undefined}
            className="flex w-[78px] shrink-0 flex-col items-center gap-1.5"
          >
            {t.patrocinada && <Impresion pieza={t.pieza_id} campana={t.campana_id} />}
            <Circulo aro={ARO_TIENDA} alias={t.alias} foto={t.foto_perfil} verificada={t.verificada} />
            {t.patrocinada && <Patrocinado />}
          </Link>
        ))}
      </div>
      {abierto !== null && (
        <VisorHistorias
          grupos={lista.map((g, k) => (k === abierto ? { ...g, historias: desdeSinVer(g, vistas) } : g))}
          inicio={abierto}
          onCerrar={() => {
            setAbierto(null);
            setVistas(historiasVistas());
          }}
        />
      )}
    </>
  );
}

/** Para retomar donde quedó: rota la lista para empezar en la primera sin ver (si las vio todas, desde el principio) */
function desdeSinVer(g: GrupoHistorias, vistas: Set<string>) {
  const k = g.historias.findIndex((h) => !vistas.has(h.id));
  return k <= 0 ? g.historias : g.historias.slice(k);
}
