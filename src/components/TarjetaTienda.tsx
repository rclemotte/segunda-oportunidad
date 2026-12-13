import Link from 'next/link';
import { urlFoto } from '@/lib/storage';
import { BadgeCheck, MapPin, Store } from 'lucide-react';
import type { Tienda } from '@/lib/tipos';
import { SelloClub } from './SelloClub';
import { AvatarTienda } from './AvatarTienda';
import { Patrocinado } from './ads/Patrocinado';
import { Impresion } from './ads/Impresion';
import { urlClic } from '@/lib/anunciosVistos';

export function TarjetaTienda({ tienda }: { tienda: Tienda }) {
  return (
    <Link
      href={tienda.patrocinada ? urlClic(tienda.pieza_id, `/tienda/${tienda.slug || tienda.id}`) : `/tienda/${tienda.slug || tienda.id}`}
      prefetch={tienda.patrocinada ? false : undefined}
      className="tarjeta flex items-center gap-3 p-4 transition hover:bg-lavanda/40"
    >
      {tienda.patrocinada && <Impresion pieza={tienda.pieza_id} campana={tienda.campana_id} />}
      <AvatarTienda alias={tienda.alias} foto={tienda.foto_perfil} className="h-12 w-12 rounded-2xl bg-violeta text-lg text-lila" />
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1 truncate font-bold text-violeta">
          {tienda.alias}
          {tienda.verificada && <BadgeCheck className="h-4 w-4 shrink-0 text-ok" aria-label="Vendedor verificado" />}
        </p>
        <p className="flex items-center gap-1 text-[12px] text-carbon-500">
          <MapPin className="h-3 w-3" /> {tienda.ciudad} · {tienda.prendas_activas} {tienda.prendas_activas === 1 ? 'prenda' : 'prendas'}
        </p>
      </div>
      {tienda.patrocinada ? <Patrocinado /> : tienda.club ? <SelloClub chico /> : tienda.premium && <span className="shrink-0 rounded-full bg-lila px-2.5 py-1 text-[11px] font-bold text-violeta">Destacada</span>}
    </Link>
  );
}

export function GrillaTiendas({ tiendas }: { tiendas: Tienda[] }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {tiendas.map((t) => (
        <TarjetaTienda key={t.id} tienda={t} />
      ))}
    </div>
  );
}

/** Portada: carrusel en el celular y hasta 4 tarjetas con fotos en la computadora. */
export function VitrinaTiendas({ tiendas, vitrina }: { tiendas: Tienda[]; vitrina: Record<string, { fotos: string[]; pct2: number }> }) {
  return (
    <div className="sin-scroll -mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-1 md:mx-0 md:grid md:grid-cols-4 md:px-0">
      {tiendas.map((t, i) => {
        const v = vitrina[t.id] ?? { fotos: [], pct2: 0 };
        const fotos = [...v.fotos, ...Array(3).fill(null)].slice(0, 3) as (string | null)[];
        return (
          <Link
            key={t.id}
            href={t.patrocinada ? urlClic(t.pieza_id, `/tienda/${t.slug || t.id}`) : `/tienda/${t.slug || t.id}`}
            prefetch={t.patrocinada ? false : undefined}
            className={`tarjeta w-[78%] shrink-0 snap-start overflow-hidden p-0 transition hover:shadow-lg md:w-auto ${i >= 4 ? 'md:hidden' : ''}`}
          >
            <div className="relative grid h-32 grid-cols-3 gap-0.5 bg-lavanda">
              {t.patrocinada && <Patrocinado blanca className="absolute right-2 top-2 z-10" />}
              {t.patrocinada && <Impresion pieza={t.pieza_id} campana={t.campana_id} />}
              {t.foto_portada ? (
                <img src={urlFoto(t.foto_portada)} alt="" loading="lazy" className="col-span-3 h-full w-full object-cover" />
              ) : fotos.map((f, k) =>
                f ? (
                  <img key={k} src={urlFoto(f)} alt="" loading="lazy" className="h-full w-full object-cover" />
                ) : (
                  <span key={k} className="grid place-items-center text-violeta/30">
                    <Store className="h-6 w-6" />
                  </span>
                ),
              )}
            </div>
            <div className="relative px-4 pb-4 pt-7">
              <AvatarTienda alias={t.alias} foto={t.foto_perfil} className="absolute -top-6 left-4 h-12 w-12 rounded-2xl border-4 border-white bg-violeta text-lg text-lila" />
              <p className="flex items-center gap-1 truncate font-bold text-violeta">
                {t.alias}
                {t.verificada && <BadgeCheck className="h-4 w-4 shrink-0 text-ok" aria-label="Vendedor verificado" />}
              </p>
              <p className="flex items-center gap-1 text-[12px] text-carbon-500">
                <MapPin className="h-3 w-3" /> {t.ciudad} · {t.prendas_activas} {t.prendas_activas === 1 ? 'producto' : 'productos'}
              </p>
              {(t.fundadora || t.club || v.pct2 > 0) && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {t.club && <SelloClub chico />}
                  {t.fundadora && <span className="rounded-full bg-violeta px-2 py-0.5 text-[11px] font-bold text-lila">★ Tienda Fundadora</span>}
                  {v.pct2 > 0 && <span className="rounded-full bg-lila px-2 py-0.5 text-[11px] font-bold text-violeta">2ª prenda −{v.pct2}%</span>}
                </div>
              )}
            </div>
          </Link>
        );
      })}
    </div>
  );
}
