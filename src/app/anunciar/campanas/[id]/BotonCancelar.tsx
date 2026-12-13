'use client';

import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { cancelarCampana } from '../../actions';

export function BotonCancelar({ id }: { id: string }) {
  const [pendiente, start] = useTransition();
  const router = useRouter();
  return (
    <button
      type="button"
      className="btn-secundario h-11 w-full text-error"
      disabled={pendiente}
      onClick={() => {
        if (!confirm('¿Cancelar esta campaña? Se libera el lugar reservado.')) return;
        start(async () => {
          const r = await cancelarCampana(id);
          if (r.error) alert(r.error);
          router.refresh();
        });
      }}
    >
      {pendiente ? '…' : 'Cancelar campaña'}
    </button>
  );
}
