import { Sparkles } from 'lucide-react';

/** Etiqueta lila que llevan todos los anuncios pagados de Pasamanos Ads. */
export function Patrocinado({ className = '', blanca = false }: { className?: string; blanca?: boolean }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-bold text-violeta-700 ${blanca ? 'bg-white/95 shadow-sm' : 'bg-lila'} ${className}`}
      title="Anuncio pagado en Pasamanos Ads"
    >
      <Sparkles className="h-3 w-3" /> Patrocinado
    </span>
  );
}
