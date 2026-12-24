'use client';

import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { gs } from '@/lib/format';
import { anularVenta } from './actions';

export function BotonAnular({ id, numero, cobrado = 0 }: { id: string; numero: number; cobrado?: number }) {
  const [pendiente, start] = useTransition();
  const router = useRouter();
  return (
    <button
      type="button"
      className="btn-peligro h-10 px-3 text-[13px]"
      disabled={pendiente}
      onClick={() =>
        confirm(`¿Anular la venta #${numero}? El stock vuelve al inventario.${cobrado ? ` También se anulan los cobros de ${gs(cobrado)} que ya te hizo el cliente: devolvéselos.` : ''}`) &&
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
