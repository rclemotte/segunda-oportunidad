'use client';

import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, Trash2 } from 'lucide-react';
import { borrarHistoria } from './actions';

export function BorrarHistoria({ id }: { id: string }) {
  const [pendiente, start] = useTransition();
  const router = useRouter();
  return (
    <button
      type="button"
      disabled={pendiente}
      onClick={() => {
        if (!confirm('¿Borrar esta historia? Se borran también sus números.')) return;
        start(async () => {
          const r = await borrarHistoria(id);
          if (r.error) alert(r.error);
          router.refresh();
        });
      }}
      className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-carbon-500 hover:bg-error-bg hover:text-error"
      aria-label="Borrar historia"
    >
      {pendiente ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
    </button>
  );
}
