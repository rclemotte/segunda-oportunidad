'use client';

import { useEffect } from 'react';
import { COOKIE_VISTOS, hoyPy, sumarVistos } from '@/lib/anunciosVistos';

/** Suma en la cookie del navegador las campañas que se mostraron (tope por persona y día). No manda nada al servidor. */
export function VistoAnuncio({ campanas }: { campanas: string[] }) {
  const clave = campanas.join(',');
  useEffect(() => {
    if (!clave) return;
    const actual = document.cookie.split('; ').find((c) => c.startsWith(`${COOKIE_VISTOS}=`))?.slice(COOKIE_VISTOS.length + 1);
    const valor = sumarVistos(actual, hoyPy(), clave.split(','));
    document.cookie = `${COOKIE_VISTOS}=${encodeURIComponent(valor)}; path=/; max-age=${60 * 60 * 36}; samesite=lax`;
  }, [clave]);
  return null;
}
