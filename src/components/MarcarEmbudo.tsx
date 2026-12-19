'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { marcarEmbudo, type PasoEmbudo } from '@/lib/embudo';

const RUTAS_INTERNAS = ['/admin', '/logistica', '/transportadora', '/vender/caja', '/proveedor'];

/** Marca un paso del embudo de compra (0082) al mostrarse. No muestra nada. */
export function MarcarEmbudo({ paso }: { paso: PasoEmbudo }) {
  useEffect(() => marcarEmbudo(paso), [paso]);
  return null;
}

/** Paso 1: entró a la web. Va en el layout; no cuenta pantallas de trabajo. */
export function MarcarVisita() {
  const ruta = usePathname();
  useEffect(() => {
    if (!RUTAS_INTERNAS.some((r) => ruta.startsWith(r))) marcarEmbudo('visita');
  }, [ruta]);
  return null;
}
