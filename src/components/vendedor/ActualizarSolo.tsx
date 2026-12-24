'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

const CADA_MS = 60_000;

/** Mantiene al día el panel (saldos, insignias, ventas): al volver a la app y cada minuto mientras está a la vista. */
export function ActualizarSolo({ generado }: { generado: number }) {
  const router = useRouter();

  useEffect(() => {
    // Al volver con el botón Atrás, Next puede mostrar la copia guardada: si es vieja, se pide de nuevo
    let ultima = generado;
    const actualizar = (minimo: number) => {
      if (document.visibilityState !== 'visible' || Date.now() - ultima < minimo) return;
      ultima = Date.now();
      router.refresh();
    };
    const alVolver = () => actualizar(5_000);
    alVolver();
    const reloj = setInterval(() => actualizar(CADA_MS / 2), CADA_MS);
    document.addEventListener('visibilitychange', alVolver);
    return () => {
      clearInterval(reloj);
      document.removeEventListener('visibilitychange', alVolver);
    };
    // Solo al montar: `generado` cambia con cada actualización y no tiene que reiniciar el reloj
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router]);

  return null;
}
