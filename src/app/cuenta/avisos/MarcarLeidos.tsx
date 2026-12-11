'use client';

import { useEffect } from 'react';
import { marcarAvisosLeidos } from '../compras/actions';

/** Al abrir la página, los avisos quedan leídos (el punto de la campanita desaparece en la próxima navegación). */
export function MarcarLeidos() {
  useEffect(() => {
    marcarAvisosLeidos();
  }, []);
  return null;
}
