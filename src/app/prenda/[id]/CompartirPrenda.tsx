'use client';

import { useState } from 'react';
import { Check, Share2 } from 'lucide-react';

/** Botón redondo para compartir la prenda: menú nativo del celular (WhatsApp, Instagram…) o copiar el link */
export function CompartirPrenda({ titulo, precio }: { titulo: string; precio: string }) {
  const [copiado, setCopiado] = useState(false);
  async function compartir() {
    const url = window.location.href.split('?')[0];
    if (navigator.share) {
      try {
        await navigator.share({ title: titulo, text: `${titulo} a ${precio} en Pasamanos`, url });
      } catch {
        /* canceló */
      }
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    } catch {
      /* el navegador no dejó copiar */
    }
  }
  return (
    <button type="button" onClick={compartir} aria-label={copiado ? 'Link copiado' : 'Compartir'} className="grid h-10 w-10 place-items-center rounded-full bg-white/95 text-violeta shadow-sm">
      {copiado ? <Check className="h-[18px] w-[18px]" /> : <Share2 className="h-[18px] w-[18px]" />}
    </button>
  );
}
