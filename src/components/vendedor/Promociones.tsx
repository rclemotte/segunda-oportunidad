'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ChevronDown, ChevronRight, Crown, CircleDashed, Landmark, Layers, Megaphone, Rocket, type LucideIcon } from 'lucide-react';

const ICONOS: Record<string, LucideIcon> = { multiplica: Layers, club: Crown, bancos: Landmark, ads: Megaphone, emprende: Rocket, historias: CircleDashed };
const INICIALES = 2;

export type Promo = { id: keyof typeof ICONOS; titulo: string; texto: string; href: string };

/** Promociones y beneficios: banners compactos. En el celular salen dos y el resto con «Ver todas». */
export function Promociones({ promos }: { promos: Promo[] }) {
  const [todas, setTodas] = useState(false);
  return (
    <section className="mt-6" aria-labelledby="promos-titulo">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 id="promos-titulo" className="text-[clamp(16px,4.6vw,18px)] font-extrabold text-tinta">Promociones y beneficios</h2>
        <button
          type="button"
          onClick={() => setTodas(!todas)}
          aria-expanded={todas}
          aria-controls="promos"
          className="-mr-2 flex h-10 shrink-0 items-center gap-1 px-2 text-[13px] font-bold text-violeta md:hidden"
        >
          {todas ? 'Ver menos' : 'Ver todas'}
          <ChevronDown className={`h-4 w-4 transition-transform ${todas ? 'rotate-180' : ''}`} />
        </button>
      </div>
      <ul id="promos" className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
        {promos.map((p, i) => {
          const Icono = ICONOS[p.id];
          return (
            <li key={p.id} className={todas || i < INICIALES ? 'min-w-0' : 'hidden min-w-0 md:block'}>
              <Link
                href={p.href}
                className="flex items-center gap-3 rounded-tarjeta border border-violeta-200/70 bg-degrade-lila p-3 transition hover:border-violeta-300 active:scale-[0.99]"
              >
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-degrade-violeta text-white">
                  <Icono className="h-5 w-5" aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[14px] font-extrabold text-violeta-700">{p.titulo}</span>
                  <span className="block text-[12.5px] leading-snug text-carbon-500">{p.texto}</span>
                </span>
                <ChevronRight className="h-5 w-5 shrink-0 text-violeta" aria-hidden />
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
