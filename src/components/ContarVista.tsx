'use client';

import { useEffect } from 'react';
import { crearClienteNavegador } from '@/lib/supabase/client';

/** Cuenta una visita a un producto o a una tienda (0074), una vez por sesión del navegador. No muestra nada. */
export function ContarVista({ prenda, vendedor }: { prenda?: string; vendedor?: string }) {
  useEffect(() => {
    const clave = `pm-vista-${prenda ?? `t-${vendedor}`}`;
    try {
      if (sessionStorage.getItem(clave)) return;
      sessionStorage.setItem(clave, '1');
    } catch {
      /* sin almacenamiento: se cuenta igual */
    }
    crearClienteNavegador()
      .rpc('registrar_vista', { p_prenda: prenda ?? null, p_vendedor: prenda ? null : vendedor ?? null })
      .then(
        () => {},
        () => {},
      );
  }, [prenda, vendedor]);
  return null;
}
