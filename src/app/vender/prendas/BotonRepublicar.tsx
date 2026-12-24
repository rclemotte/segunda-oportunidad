'use client';

import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { RefreshCw } from 'lucide-react';
import { republicarPrenda } from '../publicar/actions';

/** Botón grande de Republicar para la pantalla de edición de la prenda */
export function BotonRepublicar({ id, texto, esperaHoras = 0 }: { id: string; texto: string; esperaHoras?: number }) {
  const [pendiente, start] = useTransition();
  const router = useRouter();
  return (
    <div className="tarjeta mb-4 flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
      <p className="min-w-0 flex-1 text-[13px] text-carbon-500">{texto}</p>
      <button
        className="btn-primario h-11 shrink-0"
        disabled={pendiente || esperaHoras > 0}
        onClick={() =>
          start(async () => {
            const r = await republicarPrenda(id);
            if (r.error) alert(r.error);
            router.refresh();
          })
        }
      >
        <RefreshCw className={`h-4 w-4 ${pendiente ? 'animate-spin' : ''}`} /> {pendiente ? 'Republicando…' : esperaHoras > 0 ? `Podés en ${esperaHoras} h` : 'Republicar ahora'}
      </button>
    </div>
  );
}
