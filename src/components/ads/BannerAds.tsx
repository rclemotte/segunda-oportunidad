'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { urlAnuncio } from '@/lib/ads';
import type { ItemAnuncio } from '@/lib/anuncios';
import { Patrocinado } from './Patrocinado';
import { Impresion } from './Impresion';
import { urlClic } from '@/lib/anunciosVistos';

/** Banner de Pasamanos Ads: si hay varios rotan cada 6 segundos (hasta 3); uno exclusivo va solo. */
export function BannerAds({ items, alto = 'principal' }: { items: ItemAnuncio[]; alto?: 'principal' | 'categoria' }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (items.length < 2) return;
    const t = setInterval(() => setI((x) => (x + 1) % items.length), 6000);
    return () => clearInterval(t);
  }, [items.length]);
  if (!items.length) return null;
  const a = items[i % items.length];
  const proporcion = alto === 'principal' ? 'aspect-[3/1]' : 'aspect-[4/1]';
  const imagen = (
    <>
      <Impresion key={a.pieza_id} pieza={a.pieza_id} campana={a.campana_id} />
      <picture>
        {a.imagen_movil && <source media="(max-width: 767px)" srcSet={urlAnuncio(a.imagen_movil)} />}
        <img src={urlAnuncio(a.imagen)} alt={a.titulo || 'Anuncio'} className="h-full w-full object-cover" />
      </picture>
    </>
  );
  const externo = !!a.enlace && /^https:\/\//i.test(a.enlace);
  // Con imagen para celular, en el celular el banner es más alto; sin ella se respeta la proporción para no cortar el texto
  const movil = a.imagen_movil ? (alto === 'principal' ? 'max-md:aspect-[2/1]' : 'max-md:aspect-[3/1]') : '';
  const clase = `relative block overflow-hidden rounded-2xl bg-lavanda shadow-tarjeta md:rounded-3xl ${proporcion} ${movil}`;
  return (
    <section aria-label="Anuncio">
      {!a.enlace ? (
        <div className={clase}>{imagen}</div>
      ) : externo ? (
        <a href={urlClic(a.pieza_id, a.enlace)} target="_blank" rel="sponsored noopener noreferrer" className={clase}>{imagen}</a>
      ) : (
        <Link href={urlClic(a.pieza_id, a.enlace)} prefetch={false} className={clase}>{imagen}</Link>
      )}
      <div className="mt-1.5 flex items-center justify-between gap-2 px-1">
        <span className="flex items-center gap-2">
          <Patrocinado />
          <Link href={`/anuncios/${a.pieza_id}`} prefetch={false} className="text-[11px] font-semibold text-carbon-500 underline">¿Por qué veo esto?</Link>
        </span>
        {items.length > 1 && (
          <span className="flex gap-1.5">
            {items.map((x, k) => (
              <button
                key={x.pieza_id}
                aria-label={`Anuncio ${k + 1}`}
                onClick={() => setI(k)}
                className={`h-1.5 rounded-full transition-all ${k === i % items.length ? 'w-5 bg-violeta' : 'w-1.5 bg-violeta/30'}`}
              />
            ))}
          </span>
        )}
      </div>
    </section>
  );
}
