import Link from 'next/link';
import { ArrowRight, type LucideIcon } from 'lucide-react';

/** Título de sección de la portada: ícono púrpura + título + "Ver todo →" a la derecha. */
export function TituloSeccion({ icono: Icono, titulo, sub, href, accion = 'Ver todo' }: { icono?: LucideIcon; titulo: string; sub?: string; href?: string; accion?: string }) {
  return (
    <div className="mb-3 flex items-end justify-between gap-3">
      <div className="min-w-0">
        <h2 className="flex items-center gap-2 text-[19px] font-extrabold text-tinta md:text-xl">
          {Icono && <Icono className="h-5 w-5 shrink-0 text-violeta" strokeWidth={2.4} />}
          {titulo}
        </h2>
        {sub && <p className="truncate text-[12px] text-carbon-500">{sub}</p>}
      </div>
      {href && (
        <Link href={href} className="flex shrink-0 items-center gap-1 text-[13px] font-bold text-violeta">
          {accion} <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      )}
    </div>
  );
}
