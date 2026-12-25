import Link from 'next/link';
import { ChevronRight } from 'lucide-react';

/** Título de una sección del panel, con su acceso a la derecha */
export function Seccion({ id, titulo, nota, ver, children }: { id: string; titulo: string; nota?: string; ver?: { texto: string; href: string }; children: React.ReactNode }) {
  return (
    <section className="mt-6" aria-labelledby={`${id}-titulo`}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 id={`${id}-titulo`} className="text-[clamp(16px,4.6vw,18px)] font-extrabold leading-tight text-tinta">
          {titulo}
          {nota && <span className="block text-[12px] font-semibold text-carbon-500">{nota}</span>}
        </h2>
        {ver && (
          <Link href={ver.href} className="-mr-2 flex h-10 shrink-0 items-center gap-1 px-2 text-[13px] font-bold text-violeta">
            {ver.texto} <ChevronRight className="h-4 w-4" aria-hidden />
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}
