'use client';

import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { anularVenta } from './actions';

export function BotonAnular({ id, numero }: { id: string; numero: number }) {
  const [pendiente, start] = useTransition();
  const router = useRouter();
  return (
    <button
      type="button"
      className="btn-peligro h-8 px-3 text-[13px]"
      disabled={pendiente}
      onClick={() =>
        confirm(`¿Anular la venta #${numero}? El stock vuelve al inventario.`) &&
        start(async () => {
          const r = await anularVenta(id);
          if (r.error) alert(r.error);
          router.refresh();
        })
      }
    >
      Anular
    </button>
  );
}
