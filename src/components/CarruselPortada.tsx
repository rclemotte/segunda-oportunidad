'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { ArrowRight, Info, Percent, Sparkles, Store } from 'lucide-react';
import { urlAnuncio } from '@/lib/ads';
import type { ItemAnuncio } from '@/lib/anuncios';
import { urlClic } from '@/lib/anunciosVistos';
import { Figura } from '@/components/Logo';
import { Patrocinado } from '@/components/ads/Patrocinado';
import { Impresion } from '@/components/ads/Impresion';

type Propio = {
  id: string;
  antetitulo?: string;
  titulo: ReactNode;
  texto: string;
  boton: { texto: string; href: string };
  segundo?: { texto: string; href: string };
  icono?: ReactNode;
  fondo: string;
};

// Slides propios de Pasamanos. El primero dice qué es Pasamanos y lleva el h1 de la página.
// Lima solo en el botón principal de cada slide (llamada a la acción).
function propios(logueado: boolean): Propio[] {
  return [
    {
      id: 'inicio',
      antetitulo: 'Marketplace de moda · Paraguay',
      titulo: (
        <>
          Comprá y vendé ropa <span className="text-lila">nueva, outlet y de segunda mano.</span>
        </>
      ),
      texto: 'Registrarte es gratis. Publicás en 2 minutos y cobrás cuando el comprador recibe.',
      boton: logueado ? { texto: 'Explorar', href: '/buscar' } : { texto: 'Registrate gratis', href: '/registro' },
      segundo: logueado ? { texto: 'Vender', href: '/vender' } : { texto: 'Ver productos', href: '/buscar' },
      fondo: 'bg-[linear-gradient(115deg,#8458C2_0%,#7543B5_50%,#5F3497_100%)]',
    },
    {
      id: 'vender',
      titulo: (
        <>
          ¿Tenés ropa que no usás? <span className="text-lila">Vendela hoy.</span>
        </>
      ),
      texto: 'Publicás en 2 minutos desde el celular y cobrás por transferencia.',
      boton: { texto: 'Empezar a vender', href: logueado ? '/vender' : '/registro' },
      icono: <Store className="h-14 w-14 md:h-24 md:w-24" />,
      fondo: 'bg-[linear-gradient(115deg,#7543B5_0%,#5F3497_55%,#4A2878_100%)]',
    },
    {
      id: 'combo',
      titulo: (
        <>
          Llevá más, <span className="text-lila">pagá menos.</span>
        </>
      ),
      texto: 'Descuentos por combo en la 2ª y 3ª prenda de la misma tienda, con un solo envío.',
      boton: { texto: 'Ver productos', href: '/buscar' },
      icono: <Percent className="h-14 w-14 md:h-24 md:w-24" />,
      fondo: 'bg-[linear-gradient(115deg,#7543B5_0%,#5F3497_50%,#292333_100%)]',
    },
    {
      id: 'club',
      titulo: (
        <>
          Pasamanos Club: <span className="text-lila">descuentos exclusivos, gratis.</span>
        </>
      ),
      texto: 'Sumate y accedé a los beneficios de las Tiendas Club.',
      boton: { texto: 'Conocé el Club', href: '/club' },
      icono: <Sparkles className="h-14 w-14 md:h-24 md:w-24" />,
      fondo: 'bg-[linear-gradient(115deg,#A18AC1_0%,#7543B5_45%,#5F3497_100%)]',
    },
  ];
}

type Slide = { tipo: 'propio'; p: Propio } | { tipo: 'anuncio'; a: ItemAnuncio };

/** Intercala los banners pagos (Pasamanos Ads, hasta 3) entre los slides propios. Uno exclusivo va primero y solo. */
function armar(anuncios: ItemAnuncio[], logueado: boolean): Slide[] {
  const lista: Slide[] = propios(logueado).map((p) => ({ tipo: 'propio', p }));
  const exclusivo = anuncios.find((a) => a.exclusivo);
  if (exclusivo) return [{ tipo: 'anuncio', a: exclusivo }, ...lista];
  const out: Slide[] = [];
  lista.forEach((s, i) => {
    out.push(s);
    if (anuncios[i]) out.push({ tipo: 'anuncio', a: anuncios[i] });
  });
  return out;
}


/** Carrusel principal de la portada: slides lila de Pasamanos + banners patrocinados. Se desliza con el dedo y avanza solo. */
/** `segundos`: cada cuánto avanza solo (Admin → Ads → Parámetros, ajuste `portada_segundos`; 0 = no avanza). */
export function CarruselPortada({ anuncios, logueado = false, segundos = 5 }: { anuncios: ItemAnuncio[]; logueado?: boolean; segundos?: number }) {
  const slides = armar(anuncios, logueado);
  const pista = useRef<HTMLDivElement>(null);
  const [actual, setActual] = useState(0);
  const pausa = useRef(false);

  const ir = useCallback((i: number) => {
    const el = pista.current;
    if (!el) return;
    el.scrollTo({ left: i * el.clientWidth, behavior: 'smooth' });
  }, []);

  // Punto activo según el scroll (también cuando desliza con el dedo)
  useEffect(() => {
    const el = pista.current;
    if (!el) return;
    const alMover = () => setActual(Math.round(el.scrollLeft / Math.max(1, el.clientWidth)));
    el.addEventListener('scroll', alMover, { passive: true });
    return () => el.removeEventListener('scroll', alMover);
  }, []);

  // Avanza solo; se frena mientras lo tocan o el mouse está encima, y si piden menos movimiento
  useEffect(() => {
    if (slides.length < 2 || !(segundos > 0)) return;
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const t = setInterval(() => {
      if (pausa.current || document.hidden) return;
      ir((actual + 1) % slides.length);
    }, segundos * 1000);
    return () => clearInterval(t);
  }, [actual, slides.length, ir, segundos]);

  const frenar = () => (pausa.current = true);
  const seguir = () => (pausa.current = false);

  return (
    <section aria-roledescription="carrusel" aria-label="Novedades de Pasamanos" className="relative">
      <div
        ref={pista}
        onPointerEnter={frenar}
        onPointerLeave={seguir}
        onTouchStart={frenar}
        onTouchEnd={() => setTimeout(seguir, 3000)}
        className="sin-scroll flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain rounded-3xl shadow-flotante"
      >
        {slides.map((s, i) => (
          <div
            key={s.tipo === 'propio' ? s.p.id : s.a.pieza_id}
            role="group"
            aria-roledescription="slide"
            aria-label={`${i + 1} de ${slides.length}`}
            className="relative aspect-[16/10] w-full shrink-0 snap-start overflow-hidden md:aspect-[3/1]"
          >
            {s.tipo === 'propio' ? <SlidePropio p={s.p} primero={i === 0 || (i === 1 && slides[0].tipo === 'anuncio')} /> : <SlideAnuncio a={s.a} />}
          </div>
        ))}
      </div>
      {slides.length > 1 && (
        <div className="absolute inset-x-0 bottom-2.5 flex justify-center gap-1.5 md:bottom-4">
          {slides.map((s, k) => (
            <button
              key={k}
              type="button"
              aria-label={`Ir al ${k + 1}`}
              aria-current={k === actual}
              onClick={() => ir(k)}
              className={`h-1.5 rounded-full shadow-sm transition-all ${k === actual ? 'w-5 bg-white' : 'w-1.5 bg-white/50'}`}
            />
          ))}
        </div>
      )}
    </section>
  );
}

function SlidePropio({ p, primero }: { p: Propio; primero: boolean }) {
  const Titulo = primero ? 'h1' : 'p';
  return (
    <div className={`flex h-full items-center px-5 pb-6 text-white md:px-12 md:pb-0 ${p.fondo}`}>
      {/* Brillos de fondo */}
      <span className="pointer-events-none absolute -right-12 -top-16 h-48 w-48 rounded-full bg-white/10 md:h-80 md:w-80" />
      <span className="pointer-events-none absolute -bottom-20 right-16 h-40 w-40 rounded-full bg-violeta-300/25 md:h-64 md:w-64" />
      <span className="pointer-events-none absolute -right-4 top-1/2 grid h-32 w-32 -translate-y-1/2 place-items-center rounded-full bg-white/15 text-white/90 md:right-12 md:h-56 md:w-56">
        {p.icono ?? <Figura className="h-auto w-16 md:w-28" />}
      </span>
      <div className="relative z-10 max-w-[68%] md:max-w-xl">
        {p.antetitulo && <p className="mb-0.5 whitespace-nowrap text-[10.5px] font-bold uppercase text-white/80 md:mb-2 md:text-[13px] md:tracking-wide">{p.antetitulo}</p>}
        <Titulo className="text-[19px] font-extrabold leading-[1.15] tracking-tight md:text-[40px]">{p.titulo}</Titulo>
        <p className="mt-1 hidden text-[15px] text-white/85 md:block">{p.texto}</p>
        <div className="mt-3 flex flex-wrap gap-2 md:mt-6 md:gap-3">
          <Link href={p.boton.href} className="btn h-10 bg-lima px-4 text-[14px] font-extrabold text-tinta shadow-[0_4px_14px_rgba(41,35,51,0.25)] hover:bg-lima-600 md:h-12 md:px-6 md:text-base">
            {p.boton.texto} <ArrowRight className="h-3.5 w-3.5 md:h-4 md:w-4" />
          </Link>
          {p.segundo && (
            <Link href={p.segundo.href} className="btn hidden h-10 border border-white/60 px-4 text-[13px] text-white hover:bg-white/10 md:inline-flex md:h-12 md:px-5 md:text-sm">
              {p.segundo.texto}
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}

function SlideAnuncio({ a }: { a: ItemAnuncio }) {
  const externo = !!a.enlace && /^https:\/\//i.test(a.enlace);
  const imagen = (
    <>
      <Impresion pieza={a.pieza_id} campana={a.campana_id} />
      <picture>
        {a.imagen_movil && <source media="(max-width: 767px)" srcSet={urlAnuncio(a.imagen_movil)} />}
        {/* En el celular la imagen se ve entera (sin cortar el texto) sobre fondo lila */}
        <img src={urlAnuncio(a.imagen)} alt={a.titulo || 'Anuncio'} className="h-full w-full object-contain md:object-cover" />
      </picture>
    </>
  );
  const clase = 'block h-full w-full bg-lila';
  return (
    <>
      {!a.enlace ? (
        <div className={clase}>{imagen}</div>
      ) : externo ? (
        <a href={urlClic(a.pieza_id, a.enlace)} target="_blank" rel="sponsored noopener noreferrer" className={clase}>{imagen}</a>
      ) : (
        <Link href={urlClic(a.pieza_id, a.enlace)} prefetch={false} className={clase}>{imagen}</Link>
      )}
      <Patrocinado blanca className="absolute left-3 top-3" />
      <Link
        href={`/anuncios/${a.pieza_id}`}
        prefetch={false}
        aria-label="¿Por qué veo este anuncio?"
        title="¿Por qué veo esto?"
        className="absolute right-3 top-3 grid h-7 w-7 place-items-center rounded-full bg-white/95 text-violeta-700 shadow-sm"
      >
        <Info className="h-4 w-4" />
      </Link>
    </>
  );
}
