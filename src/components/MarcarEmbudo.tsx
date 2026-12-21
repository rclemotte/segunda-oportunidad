'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { marcarEmbudo, type PasoEmbudo } from '@/lib/embudo';
import { marcarActividad } from '@/lib/actividad';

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
    if (RUTAS_INTERNAS.some((r) => ruta.startsWith(r))) return;
    marcarEmbudo('visita');
    // Actividad por persona logueada (0092): solo cuenta una visita nueva tras 30 min sin usar la web
    void marcarActividad('visita');
  }, [ruta]);
  return null;
}

/** Prenda abierta por una persona con sesión (0092, Admin → Usuarios → Más activos). */
export function MarcarFicha({ prendaId }: { prendaId: string }) {
  useEffect(() => {
    void marcarActividad('ficha', prendaId);
  }, [prendaId]);
  return null;
}
