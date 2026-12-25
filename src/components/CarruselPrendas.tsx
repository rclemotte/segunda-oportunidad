'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react';
import type { Prenda } from '@/lib/tipos';
import { TarjetaPrenda } from './TarjetaPrenda';

type PropsFila = {
  prendas: Prenda[];
  href: string;
  conPorcentaje?: boolean;
  verMas?: string;
};

/**
 * Carrusel de prendas de la portada: dos hileras (pedido de Ángel: "2 y 2") y cada una se desliza
 * por separado (pedido de Riccardo), con el dedo en el celular, arrastrando con el mouse o con las
 * flechas en la computadora.
 * Las prendas se reparten una arriba y una abajo, así lo más nuevo queda a la izquierda en las dos.
 * Cada hilera termina con su tarjeta "Ver más" que lleva al listado completo.
 * En el celular se asoma la prenda siguiente para que se note que se puede deslizar.
 * Con menos de 4 prendas va en una sola hilera (dos hileras con 2 prendas quedaría una columna sola).
 */
export function CarruselPrendas({ filas = 2, prendas, ...resto }: PropsFila & { filas?: 1 | 2 }) {
  if (filas === 1 || prendas.length < 4) return <FilaPrendas prendas={prendas} {...resto} />;
  return (
    <div className="md:space-y-1">
      <FilaPrendas prendas={prendas.filter((_, i) => i % 2 === 0)} {...resto} />
      <FilaPrendas prendas={prendas.filter((_, i) => i % 2 === 1)} {...resto} />
    </div>
  );
}

/** Una hilera con su propio deslizamiento, arrastre y flechas. */
function FilaPrendas({ prendas, href, conPorcentaje = false, verMas = 'Ver más' }: PropsFila) {
  const pista = useRef<HTMLDivElement>(null);
  const [puedeIzq, setPuedeIzq] = useState(false);
  const [puedeDer, setPuedeDer] = useState(false);
  // Arrastre con mouse: posición inicial y si se movió lo suficiente como para no contar como clic
  const arrastre = useRef<{ x: number; scroll: number; movio: boolean } | null>(null);
  const [arrastrando, setArrastrando] = useState(false);

  const actualizar = () => {
    const el = pista.current;
    if (!el) return;
    setPuedeIzq(el.scrollLeft > 4);
    setPuedeDer(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  };

  useEffect(() => {
    actualizar();
    window.addEventListener('resize', actualizar);
    return () => window.removeEventListener('resize', actualizar);
  }, [prendas.length]);

  const mover = (dir: 1 | -1) => {
    const el = pista.current;
    if (el) el.scrollBy({ left: dir * el.clientWidth * 0.85, behavior: 'smooth' });
  };

  // Ancho de cada columna: 2 y un poco en el celular, 3 en tablet, 4 y 5 en computadora
  const columnas = 'auto-cols-[44%] sm:auto-cols-[30%] md:auto-cols-[23%] lg:auto-cols-[18.4%]';

  return (
    <div className="group/carrusel relative">
      <div
        ref={pista}
        onScroll={actualizar}
        onPointerDown={(e) => {
          if (e.pointerType !== 'mouse' || e.button !== 0 || !pista.current) return;
          arrastre.current = { x: e.clientX, scroll: pista.current.scrollLeft, movio: false };
        }}
        onPointerMove={(e) => {
          const a = arrastre.current;
          const el = pista.current;
          if (!a || !el) return;
          const dx = e.clientX - a.x;
          if (!a.movio && Math.abs(dx) > 6) {
            a.movio = true;
            setArrastrando(true);
            // Desde acá el mouse queda "agarrado" a la fila aunque salga de ella
            el.setPointerCapture(e.pointerId);
          }
          if (a.movio) el.scrollLeft = a.scroll - dx;
        }}
        onPointerUp={() => {
          setArrastrando(false);
          // El clic que sigue al soltar se descarta solo si hubo arrastre (ver onClickCapture)
          setTimeout(() => (arrastre.current = null), 0);
        }}
        onClickCapture={(e) => {
          if (arrastre.current?.movio) {
            e.preventDefault();
            e.stopPropagation();
          }
          arrastre.current = null;
        }}
        onDragStart={(e) => e.preventDefault()}
        className={`sin-scroll -mx-4 grid grid-flow-col grid-rows-1 ${columnas} gap-3 overflow-x-auto scroll-px-4 px-4 pb-2 pt-1 md:mx-0 md:scroll-px-0 md:gap-4 md:px-0 ${
          arrastrando ? 'cursor-grabbing select-none' : 'snap-x snap-mandatory md:cursor-grab'
        }`}
      >
        {prendas.map((p) => (
          <div key={p.patrocinado ? `ad-${p.id}` : p.id} className="min-w-0 snap-start">
            <TarjetaPrenda prenda={p} conPorcentaje={conPorcentaje} />
          </div>
        ))}
        <Link
          href={href}
          className="flex min-h-[220px] min-w-0 snap-start flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-violeta-100 bg-lavanda p-4 text-center text-violeta transition hover:border-violeta hover:bg-white"
        >
          <span className="grid h-14 w-14 place-items-center rounded-full bg-violeta text-white shadow-tarjeta">
            <ArrowRight className="h-6 w-6" />
          </span>
          <span className="text-[15px] font-extrabold">{verMas}</span>
          <span className="text-[12px] text-carbon-500">Mirá todas las prendas</span>
        </Link>
      </div>

      {/* Flechas: solo en computadora (en el celular se desliza con el dedo) */}
      {puedeIzq && (
        <button
          type="button"
          aria-label="Ver anteriores"
          onClick={() => mover(-1)}
          className="absolute -left-4 top-[38%] z-10 hidden h-10 w-10 -translate-y-1/2 place-items-center rounded-full border border-violeta-100 bg-white text-violeta shadow-flotante transition hover:bg-lavanda md:grid"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
      )}
      {puedeDer && (
        <button
          type="button"
          aria-label="Ver más prendas"
          onClick={() => mover(1)}
          className="absolute -right-4 top-[38%] z-10 hidden h-10 w-10 -translate-y-1/2 place-items-center rounded-full border border-violeta-100 bg-white text-violeta shadow-flotante transition hover:bg-lavanda md:grid"
        >
          <ChevronRight className="h-5 w-5" />
        </button>
      )}
    </div>
  );
}
