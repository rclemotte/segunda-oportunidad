'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { ArrowRight, Info } from 'lucide-react';
import { urlAnuncio } from '@/lib/ads';
import type { ItemAnuncio } from '@/lib/anuncios';
import { urlClic } from '@/lib/anunciosVistos';
import { Patrocinado } from '@/components/ads/Patrocinado';
import { Impresion } from '@/components/ads/Impresion';

type Propio = {
  id: string;
  antetitulo?: string;
  titulo: ReactNode;
  texto?: string;
  /** El texto chico solo en la computadora (en el celular no entra) */
  textoSoloMd?: boolean;
  boton: { texto: string; href: string };
  /** Enlace subrayado al lado del botón (solo en la computadora) */
  segundo?: { texto: string; href: string };
  /** Chequecitos de confianza; en el celular se ven los 2 primeros */
  chips?: string[];
  /** Foto fija de la derecha (public/portadas) y su encuadre en celular / computadora */
  foto?: { src: string; pos: string };
  /** Sellos y tarjetas flotantes */
  extra?: ReactNode;
  /** En lugar de foto, el combo muestra tres productos */
  combo?: boolean;
};

// Slides propios de Pasamanos con foto, botón lima grande y sellos (maquetas aprobadas por Riccardo 2026-12-19,
// /mnt/project-files/portadas-inicio). Las medidas están en globals.css (.pt-*) en cqw, así escalan con el ancho.
// Las fotos son de Pexels (uso comercial libre). El primero dice qué es Pasamanos y lleva el h1 de la página.
function propios(logueado: boolean): Propio[] {
  const ofertas: Propio = {
    id: 'ofertas',
    antetitulo: 'Moda · Outlet · Segunda mano',
    titulo: (
      <>
        Estrená más.
        <br />
        <span className="text-lima">Gastá menos.</span>
      </>
    ),
    texto: 'Outlet, liquidaciones y segunda mano con descuentos reales.',
    textoSoloMd: true,
    boton: { texto: 'Ver ofertas ahora', href: '/buscar?categoria=ofertas' },
    chips: ['Nuevas cada día', 'Stock único'],
    foto: { src: '/portadas/ofertas.jpg', pos: 'object-[44%_20%] md:object-[45%_30%]' },
    extra: (
      <div className="pt-st pt-sello left-[calc(54%_-_9.74cqw)] top-1/2 -mt-[11.3cqw] h-[19.5cqw] w-[19.5cqw] md:left-[calc(53%_-_6.67cqw)] md:-mt-[6.67cqw] md:h-[13.33cqw] md:w-[13.33cqw]">
        <div>
          <span className="text-[2.18cqw] md:text-[1.42cqw]">LOS</span>
          <br />
          <span className="text-[3.33cqw] tracking-tight md:text-[2.25cqw]">MEJORES</span>
          <br />
          <span className="text-[2.18cqw] md:text-[1.42cqw]">DESCUENTOS</span>
        </div>
      </div>
    ),
  };
  const lista: Propio[] = [
    {
      id: 'inicio',
      antetitulo: 'Marketplace de moda · Paraguay',
      titulo: (
        <>
          Comprá y vendé ropa <span className="text-lima">nueva, outlet y de segunda mano.</span>
        </>
      ),
      boton: logueado ? { texto: 'Explorar', href: '/buscar' } : { texto: 'Registrate gratis', href: '/registro' },
      segundo: logueado ? { texto: 'Vender', href: '/vender' } : { texto: 'Ver productos', href: '/buscar' },
      chips: ['Gratis', 'Pago protegido', 'Envíos a todo el país'],
      foto: { src: '/portadas/inicio.jpg', pos: 'object-[80%_20%] md:object-[30%_30%]' },
      extra: (
        <div className="pt-st pt-sello right-[2.6cqw] top-[3.1cqw] h-[14.9cqw] w-[14.9cqw] text-[2.05cqw] md:right-[4cqw] md:top-[3cqw] md:h-[9.33cqw] md:w-[9.33cqw] md:text-[1.25cqw]">
          <div>
            <span className="text-[3.85cqw] md:text-[2.5cqw]">100%</span>
            <br />
            GRATIS
          </div>
        </div>
      ),
    },
    {
      id: 'vender',
      titulo: (
        <>
          ¿Tenés ropa que no usás? <span className="text-lima">Vendela hoy.</span>
        </>
      ),
      texto: 'Publicás en 2 minutos desde el celular y cobrás por transferencia.',
      boton: { texto: 'Publicá gratis', href: logueado ? '/vender' : '/registro' },
      segundo: { texto: '¿Cómo funciona?', href: '/como-funciona' },
      foto: { src: '/portadas/vender.jpg', pos: 'object-[50%_38%] md:object-[50%_40%]' },
      extra: (
        <div className="pt-st pt-card bottom-[6.15cqw] right-[23.6cqw] md:bottom-[3.67cqw] md:right-[25cqw]">
          <span className="bg-lima">✓</span>
          <div>
            ¡Vendiste tu remera!<small>Gs. 85.000 · hace 2 min</small>
          </div>
        </div>
      ),
    },
    {
      id: 'combo',
      titulo: (
        <>
          Llevá más, <span className="text-lima">pagá menos.</span>
        </>
      ),
      texto: 'Descuento en la 2ª, 3ª y 4ª prenda de la misma tienda, con un solo envío.',
      boton: { texto: 'Armá tu combo', href: '/buscar' },
      chips: ['Hasta −15% en la 4ª', 'Un solo envío'],
      combo: true,
    },
    {
      id: 'club',
      antetitulo: 'Pasamanos Club',
      titulo: (
        <>
          Descuentos exclusivos <span className="text-lima">y puntos en cada compra.</span>
        </>
      ),
      texto: 'Es gratis. Sumate y accedé a los beneficios de las Tiendas Club.',
      textoSoloMd: true,
      boton: { texto: 'Sumate gratis', href: '/club' },
      foto: { src: '/portadas/club.jpg', pos: 'object-[38%_25%] md:object-[40%_30%]' },
      extra: (
        <div className="pt-st pt-card bottom-[5.6cqw] right-[2cqw] md:bottom-[3.33cqw] md:right-[3cqw]">
          <span className="bg-violeta-600 text-lima">★</span>
          <div>
            +850 puntos<small>= Gs. 850 para tu próxima compra</small>
          </div>
        </div>
      ),
    },
  ];
  // Con sesión, primero las ofertas; a los visitantes primero se les cuenta qué es Pasamanos
  return logueado ? [ofertas, ...lista] : [lista[0], ofertas, ...lista.slice(1)];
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
export function CarruselPortada({
  anuncios,
  logueado = false,
  segundos = 5,
}: {
  anuncios: ItemAnuncio[];
  logueado?: boolean;
  segundos?: number;
}) {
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
            className="relative aspect-[16/11] w-full shrink-0 snap-start overflow-hidden md:aspect-[3/1]"
          >
            {s.tipo === 'propio' ? (
              <SlidePropio p={s.p} primero={i === 0 || (i === 1 && slides[0].tipo === 'anuncio')} />
            ) : (
              <SlideAnuncio a={s.a} />
            )}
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
    <div className="pt pt-fondo relative h-full text-white">
      {p.foto && (
        <div className="pt-foto">
          <img src={p.foto.src} alt="" className={p.foto.pos} loading={primero ? 'eager' : 'lazy'} />
        </div>
      )}
      {p.combo && (
        <div className="pt-prods" aria-hidden>
          <div className="pt-prod">
            <img src="/portadas/combo-remera.jpg" alt="" className="object-[50%_45%]" loading="lazy" />
            <em>1ª</em>
          </div>
          <span className="pt-mas">+</span>
          <div className="pt-prod">
            <img src="/portadas/combo-championes.jpg" alt="" loading="lazy" />
            <em>2ª −5%</em>
          </div>
          <span className="pt-mas">+</span>
          <div className="pt-prod">
            <img src="/portadas/combo-bolso.jpg" alt="" loading="lazy" />
            <em className="pt-l">3ª −10%</em>
          </div>
        </div>
      )}
      <div className="pt-txt">
        {p.antetitulo && <p className="pt-ante">{p.antetitulo}</p>}
        <Titulo className="pt-h">{p.titulo}</Titulo>
        {p.texto && <p className={`pt-sub ${p.textoSoloMd ? 'pt-solo-md' : ''}`}>{p.texto}</p>}
        <div className="pt-fila">
          <Link href={p.boton.href} className="pt-cta">
            {p.boton.texto} <ArrowRight strokeWidth={2.6} />
          </Link>
          {p.segundo && (
            <Link href={p.segundo.href} className="pt-link">
              {p.segundo.texto}
            </Link>
          )}
        </div>
        {p.chips && (
          <div className="pt-chips">
            {p.chips.map((c, k) => (
              <span key={c} className={`pt-chip ${k > 1 ? 'pt-solo-md' : ''}`}>
                <i>✓</i>
                {c}
              </span>
            ))}
          </div>
        )}
      </div>
      {p.extra && <div aria-hidden>{p.extra}</div>}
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
