'use client';

import { Share2 } from 'lucide-react';
import { HojaCompartir } from '@/components/social/HojaCompartir';

/** Compartir la tienda con un enlace que mide clics, carritos y compras (Pasamanos Social, 0075) */
export function Compartir({ titulo, vendedorId }: { titulo: string; vendedorId: string }) {
  return (
    <HojaCompartir
      vendedorId={vendedorId}
      titulo={titulo}
      texto={`Mirá la tienda ${titulo} en Pasamanos:`}
      boton={(abrir) => (
        <button type="button" onClick={abrir} className="btn h-11 w-full border border-violeta/30 font-bold text-violeta hover:bg-lavanda/50">
          <Share2 className="h-4 w-4" /> Compartir
        </button>
      )}
    />
  );
}
