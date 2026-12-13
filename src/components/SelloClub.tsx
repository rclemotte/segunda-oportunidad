import { Sparkles } from 'lucide-react';

/** Distintivo "Tienda Club" (0043). `chico` para tarjetas; normal para fichas y encabezados. */
export function SelloClub({ chico = false, className = '' }: { chico?: boolean; className?: string }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 rounded-full bg-violeta font-extrabold text-lila ${
        chico ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-1 text-[12px]'
      } ${className}`}
      title="Tienda adherida a Pasamanos Club"
    >
      <Sparkles className={chico ? 'h-3 w-3' : 'h-3.5 w-3.5'} /> Tienda Club
    </span>
  );
}
