'use client';

import { Share2 } from 'lucide-react';
import { HojaCompartir } from '@/components/social/HojaCompartir';

/** Botón redondo de la galería: abre Pasamanos Social (historia de Instagram, WhatsApp, Facebook o link) */
export function CompartirPrenda({ titulo, precio, prendaId, vendedorId }: { titulo: string; precio: string; prendaId: string; vendedorId: string }) {
  return (
    <HojaCompartir
      vendedorId={vendedorId}
      prendaId={prendaId}
      titulo={titulo}
      texto={`Mirá ${titulo} a ${precio} en Pasamanos:`}
      boton={(abrir) => (
        <button type="button" onClick={abrir} aria-label="Compartir" className="grid h-10 w-10 place-items-center rounded-full bg-white/95 text-violeta shadow-sm">
          <Share2 className="h-[18px] w-[18px]" />
        </button>
      )}
    />
  );
}
