'use client';

import { useRef, useState } from 'react';
import { Expand } from 'lucide-react';
import { VisorFotos } from '@/components/ui/VisorFotos';
import { urlFoto } from '@/lib/storage';

/**
 * Galería de la ficha (rediseño 2.0): fotos grandes que se deslizan, contador, miniaturas abajo y, al tocar, la foto a
 * pantalla completa con zoom (doble toque o clic para acercar; con dos dedos, el zoom del celular).
 */
export function Galeria({ fotos, titulo, acciones }: { fotos: string[]; titulo: string; acciones?: React.ReactNode }) {
  const [actual, setActual] = useState(0);
  const [zoom, setZoom] = useState<number | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  function irA(i: number) {
    const el = ref.current;
    if (el) el.scrollTo({ left: el.clientWidth * i, behavior: 'smooth' });
  }

  return (
    <div>
      <div className="relative">
        <div
          ref={ref}
          onScroll={(e) => {
            const el = e.currentTarget;
            setActual(Math.round(el.scrollLeft / el.clientWidth));
          }}
          className="sin-scroll flex aspect-[7/5] snap-x md:aspect-[4/5] snap-mandatory overflow-x-auto rounded-[24px] bg-lavanda"
        >
          {fotos.map((f, i) => (
            <button key={f} type="button" onClick={() => setZoom(i)} className="h-full w-full shrink-0 snap-center cursor-zoom-in" aria-label={`Ampliar foto ${i + 1}`}>
              <img src={urlFoto(f)} alt={`${titulo} · foto ${i + 1}`} className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
        {/* En el celular compartir y favorito van arriba, en la fila de volver (como en la referencia de Ángel) */}
        {acciones && <div className="absolute right-3 top-3 hidden flex-col gap-2 md:flex">{acciones}</div>}
        {fotos.length > 1 && (
          <span className="pointer-events-none absolute bottom-3 left-3 rounded-full bg-tinta/60 px-2.5 py-1 text-[12px] font-bold text-white">
            {actual + 1}/{fotos.length}
          </span>
        )}
        <button
          type="button"
          onClick={() => setZoom(actual)}
          aria-label="Ver en pantalla completa"
          className="absolute bottom-3 right-3 grid h-9 w-9 place-items-center rounded-xl bg-white/90 text-tinta shadow-tarjeta"
        >
          <Expand className="h-[18px] w-[18px]" />
        </button>
      </div>
      {fotos.length > 1 && (
        <div className="sin-scroll mt-3 flex gap-2 overflow-x-auto">
          {fotos.map((f, i) => (
            <button
              key={f}
              type="button"
              onClick={() => irA(i)}
              className={`aspect-square w-[19%] shrink-0 overflow-hidden rounded-xl border-2 md:w-20 ${i === actual ? 'border-violeta' : 'border-transparent'}`}
              aria-label={`Ver foto ${i + 1}`}
            >
              <img src={urlFoto(f)} alt="" className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      )}
      {zoom !== null && <VisorFotos fotos={fotos} inicio={zoom} titulo={titulo} onCerrar={() => setZoom(null)} onCambiar={irA} />}
    </div>
  );
}
