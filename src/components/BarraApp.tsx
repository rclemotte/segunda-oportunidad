import Link from 'next/link';
import type { LucideIcon } from 'lucide-react';
import type { Insignia } from '@/lib/panelVendedor';
import { Marca } from './panel/IconoApp';

export type ItemBarra = {
  label: string;
  icono: LucideIcon;
  /** A dónde va, o qué hace (por ejemplo, abrir el menú de secciones) */
  href?: string;
  onClick?: () => void;
  central?: boolean;
  activo?: boolean;
  insignia?: Insignia;
};

/**
 * Barra inferior del celular (rediseño 2.0 de Ángel): fondo en degradado púrpura profundo, íconos y textos blancos,
 * bordes redondeados arriba, fija abajo y el botón principal en lima, más grande, en el centro.
 * El `main` del layout y el pie dejan lugar abajo (con el área segura del celular) para que nunca tape contenido.
 */
export function BarraApp({ titulo, items }: { titulo: string; items: ItemBarra[] }) {
  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-40 rounded-t-[26px] bg-degrade-barra shadow-[0_-6px_24px_rgba(51,7,106,0.28)] md:hidden"
      aria-label={titulo}
    >
      {/* El fondo ocupa todo el ancho; los accesos no se separan de más en pantallas anchas */}
      <div className="mx-auto flex max-w-lg items-end justify-between pl-[max(env(safe-area-inset-left),8px)] pr-[max(env(safe-area-inset-right),8px)] pb-[max(env(safe-area-inset-bottom),8px)] pt-2">
        {items.map((item) => (
          <Boton key={item.label} {...item} />
        ))}
      </div>
    </nav>
  );
}

function Boton({ label, icono: Icono, href, onClick, central, activo = false, insignia }: ItemBarra) {
  const clase = central
    ? '-mt-9 flex w-16 flex-col items-center gap-1'
    : `flex w-14 flex-col items-center gap-0.5 py-1 ${activo ? 'text-white' : 'text-white/75'}`;
  const dentro = central ? (
    <>
      <span className="relative grid h-[62px] w-[62px] place-items-center rounded-full bg-lima text-violeta-800 shadow-[0_8px_20px_rgba(198,243,15,0.35)] ring-[5px] ring-[#4A1679]">
        <Icono className="h-8 w-8" strokeWidth={2.8} />
        <Marca insignia={insignia} />
      </span>
      <span className="text-[11px] font-bold text-white">{label}</span>
    </>
  ) : (
    <>
      <span className={`relative grid h-8 w-11 place-items-center rounded-xl ${activo ? 'bg-white/20' : ''}`}>
        <Icono className="h-[22px] w-[22px]" strokeWidth={activo ? 2.5 : 2} fill={activo && href === '/' ? 'currentColor' : 'none'} />
        <Marca insignia={insignia} />
      </span>
      <span className={`whitespace-nowrap text-[11px] ${activo ? 'font-bold' : 'font-semibold'}`}>{label}</span>
    </>
  );
  if (!href) return <button type="button" onClick={onClick} className={clase}>{dentro}</button>;
  return <Link href={href} aria-current={activo ? 'page' : undefined} className={clase}>{dentro}</Link>;
}
