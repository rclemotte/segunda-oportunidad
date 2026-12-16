'use client';

import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Expand, X } from 'lucide-react';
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
      {zoom !== null && <Zoom fotos={fotos} inicio={zoom} titulo={titulo} onCerrar={() => setZoom(null)} onCambiar={irA} />}
    </div>
  );
}

function Zoom({ fotos, inicio, titulo, onCerrar, onCambiar }: { fotos: string[]; inicio: number; titulo: string; onCerrar: () => void; onCambiar: (i: number) => void }) {
  const [i, setI] = useState(inicio);
  const [cerca, setCerca] = useState<{ x: number; y: number } | null>(null);
  const toque = useRef<number | null>(null);

  const ir = (n: number) => {
    const k = (n + fotos.length) % fotos.length;
    setI(k);
    setCerca(null);
    onCambiar(k);
  };

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCerrar();
      if (e.key === 'ArrowRight') ir(i + 1);
      if (e.key === 'ArrowLeft') ir(i - 1);
    };
    window.addEventListener('keydown', tecla);
    const antes = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', tecla);
      document.body.style.overflow = antes;
    };
  });

  const alternarZoom = (e: React.MouseEvent<HTMLImageElement>) => {
    if (cerca) return setCerca(null);
    const r = e.currentTarget.getBoundingClientRect();
    setCerca({ x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 });
  };

  return (
    <div className="fixed inset-0 z-[70] flex flex-col bg-black" role="dialog" aria-modal="true" aria-label={`Fotos de ${titulo}`}>
      <div className="flex items-center justify-between px-4 pt-[max(0.75rem,env(safe-area-inset-top))] text-white">
        <span className="text-sm font-bold">
          {i + 1} / {fotos.length}
        </span>
        <button type="button" onClick={onCerrar} className="grid h-11 w-11 place-items-center rounded-full hover:bg-white/15" aria-label="Cerrar">
          <X className="h-6 w-6" />
        </button>
      </div>
      <div
        className="relative flex flex-1 items-center justify-center overflow-hidden"
        style={{ touchAction: cerca ? 'pinch-zoom' : 'pan-y pinch-zoom' }}
        onTouchStart={(e) => (toque.current = e.touches.length === 1 ? e.touches[0].clientX : null)}
        onTouchEnd={(e) => {
          if (cerca || toque.current === null) return;
          const dx = e.changedTouches[0].clientX - toque.current;
          if (Math.abs(dx) > 50) ir(dx < 0 ? i + 1 : i - 1);
        }}
      >
        <img
          src={urlFoto(fotos[i])}
          alt={`${titulo} · foto ${i + 1}`}
          onClick={alternarZoom}
          className={`h-full w-full select-none object-contain transition-transform duration-200 ${cerca ? 'scale-[2.5] cursor-zoom-out' : 'cursor-zoom-in'}`}
          style={cerca ? { transformOrigin: `${cerca.x}% ${cerca.y}%` } : undefined}
          draggable={false}
        />
        {fotos.length > 1 && (
          <>
            <button type="button" onClick={() => ir(i - 1)} className="absolute left-3 hidden h-11 w-11 place-items-center rounded-full bg-white/15 text-white hover:bg-white/25 md:grid" aria-label="Anterior">
              <ChevronLeft className="h-6 w-6" />
            </button>
            <button type="button" onClick={() => ir(i + 1)} className="absolute right-3 hidden h-11 w-11 place-items-center rounded-full bg-white/15 text-white hover:bg-white/25 md:grid" aria-label="Siguiente">
              <ChevronRight className="h-6 w-6" />
            </button>
          </>
        )}
      </div>
      <p className="pb-[max(1rem,env(safe-area-inset-bottom))] pt-2 text-center text-[12px] text-white/60">Tocá la foto para acercar · deslizá para ver otra</p>
    </div>
  );
}
