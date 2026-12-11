'use client';

import { useState } from 'react';
import { Check, Share2 } from 'lucide-react';

export function Compartir({ titulo }: { titulo: string }) {
  const [copiado, setCopiado] = useState(false);
  async function compartir() {
    const url = window.location.href;
    if (navigator.share) {
      try {
        await navigator.share({ title: titulo, text: `Mirá ${titulo} en Pasamanos`, url });
        return;
      } catch {
        return;
      }
    }
    await navigator.clipboard.writeText(url);
    setCopiado(true);
    setTimeout(() => setCopiado(false), 2000);
  }
  return (
    <button type="button" onClick={compartir} className="btn h-11 w-full border border-violeta/30 font-bold text-violeta hover:bg-lavanda/50">
      {copiado ? <Check className="h-4 w-4" /> : <Share2 className="h-4 w-4" />} {copiado ? 'Link copiado' : 'Compartir'}
    </button>
  );
}
