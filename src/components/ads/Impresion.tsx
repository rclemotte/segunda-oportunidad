'use client';

import { useEffect, useRef } from 'react';
import { COOKIE_VISTOS, hoyPy, sumarVistos } from '@/lib/anunciosVistos';

// Las impresiones se juntan y se mandan de a tandas
const cola = new Set<string>();
const campanas: string[] = [];
let reloj: ReturnType<typeof setTimeout> | null = null;

function enviar() {
  reloj = null;
  const piezas = Array.from(cola);
  cola.clear();
  if (campanas.length) {
    // Tope por persona y día: se suma en la cookie del navegador
    const actual = document.cookie.split('; ').find((c) => c.startsWith(`${COOKIE_VISTOS}=`))?.slice(COOKIE_VISTOS.length + 1);
    const valor = sumarVistos(actual, hoyPy(), campanas.splice(0));
    document.cookie = `${COOKIE_VISTOS}=${encodeURIComponent(valor)}; path=/; max-age=${60 * 60 * 36}; samesite=lax`;
  }
  if (!piezas.length) return;
  fetch('/api/ads/impresiones', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ piezas }), keepalive: true }).catch(() => {});
}

/**
 * Cuenta una impresión cuando el anuncio (el elemento que contiene a este componente) se ve al menos a la mitad.
 * Una sola vez por pieza y por página.
 */
export function Impresion({ pieza, campana }: { pieza?: string; campana?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current?.parentElement;
    if (!el || !pieza || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(
      (es) => {
        if (!es.some((e) => e.isIntersecting)) return;
        io.disconnect();
        if (cola.has(pieza)) return;
        cola.add(pieza);
        if (campana && !campanas.includes(campana)) campanas.push(campana);
        if (!reloj) reloj = setTimeout(enviar, 800);
      },
      { threshold: 0.5 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [pieza, campana]);
  return <span ref={ref} hidden />;
}
