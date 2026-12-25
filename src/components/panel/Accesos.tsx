'use client';

import { useState } from 'react';
import { ChevronDown, type LucideIcon } from 'lucide-react';
import type { Insignias } from '@/lib/panelVendedor';
import { IconoApp } from './IconoApp';

export type Acceso = { id: string; nombre: string; href: string; icono: LucideIcon };
const INICIALES = 9;
const INICIALES_ANCHO = 12;

/**
 * Cuadrícula de accesos de los paneles internos. Se ven los principales (9 en el celular, 12 en pantallas anchas)
 * y «Ver todas» abre el resto, ordenado por grupos si los hay.
 */
export function Accesos({ titulo, principales, grupos, insignias }: { titulo: string; principales: Acceso[]; grupos?: { nombre: string; accesos: Acceso[] }[]; insignias: Insignias }) {
  const [todas, setTodas] = useState(false);
  const ocultas = grupos
    ? grupos.flatMap((g) => g.accesos).filter((a) => !principales.slice(0, INICIALES).some((p) => p.id === a.id))
    : principales.slice(INICIALES);
  const hayOcultas = ocultas.some((a) => insignias[a.id]);
  const cuadricula = 'grid grid-cols-3 gap-x-2 gap-y-4 md:grid-cols-4 lg:grid-cols-6';

  return (
    <section className="mt-6" aria-labelledby="accesos-titulo">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 id="accesos-titulo" className="text-[clamp(16px,4.6vw,18px)] font-extrabold text-tinta">{titulo}</h2>
        {ocultas.length > 0 && (
          <button
            type="button"
            onClick={() => setTodas(!todas)}
            aria-expanded={todas}
            aria-controls="accesos"
            className="relative -mr-2 flex h-10 shrink-0 items-center gap-1 px-2 text-[13px] font-bold text-violeta"
          >
            {todas ? 'Ver menos' : 'Ver todas'}
            <ChevronDown className={`h-4 w-4 transition-transform ${todas ? 'rotate-180' : ''}`} aria-hidden />
            {!todas && hayOcultas && <span className="absolute right-0.5 top-1.5 h-2 w-2 rounded-full bg-insignia" aria-label="Hay novedades" />}
          </button>
        )}
      </div>
      <div id="accesos">
        {todas && grupos ? (
          <div className="space-y-5">
            {grupos.map((g) => (
              <div key={g.nombre}>
                <h3 className="mb-2.5 text-[12px] font-bold uppercase tracking-wide text-violeta-500">{g.nombre}</h3>
                <ul className={cuadricula}>
                  {g.accesos.map(({ id, ...a }) => <li key={id}><IconoApp {...a} insignia={insignias[id]} /></li>)}
                </ul>
              </div>
            ))}
          </div>
        ) : (
          <ul className={cuadricula}>
            {principales.map(({ id, ...a }, i) => (
              <li key={id} className={todas || i < INICIALES ? '' : i < INICIALES_ANCHO ? 'hidden md:block' : 'hidden'}>
                <IconoApp {...a} insignia={insignias[id]} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
