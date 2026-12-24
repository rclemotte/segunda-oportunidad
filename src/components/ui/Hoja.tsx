'use client';

import { useEffect } from 'react';
import { X } from 'lucide-react';

/** Panel que sube desde abajo en el celular y queda centrado en pantallas grandes. */
export function Hoja({ titulo, abierta, cerrar, children }: { titulo: string; abierta: boolean; cerrar: () => void; children: React.ReactNode }) {
  useEffect(() => {
    if (!abierta) return;
    const tecla = (e: KeyboardEvent) => e.key === 'Escape' && cerrar();
    const antes = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', tecla);
    return () => {
      document.body.style.overflow = antes;
      document.removeEventListener('keydown', tecla);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abierta]);

  if (!abierta) return null;
  return (
    <div className="fixed inset-0 z-[65] flex items-end justify-center bg-tinta/50 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={titulo} onClick={cerrar}>
      <div className="flex max-h-[88dvh] w-full max-w-md flex-col rounded-t-3xl bg-white shadow-xl sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-2 px-4 pb-2 pt-4">
          <h2 className="min-w-0 truncate text-[17px] font-extrabold text-tinta">{titulo}</h2>
          <button type="button" onClick={cerrar} className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-carbon-500 hover:bg-violeta-50" aria-label="Cerrar">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-[calc(16px+env(safe-area-inset-bottom))]">{children}</div>
      </div>
    </div>
  );
}
