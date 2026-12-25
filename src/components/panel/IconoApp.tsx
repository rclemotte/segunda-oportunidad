import Link from 'next/link';
import type { LucideIcon } from 'lucide-react';
import type { Insignia } from '@/lib/panelVendedor';

/** Acceso estilo pantalla de inicio del celular (paneles del vendedor, administración y Logística): ícono, nombre e insignia. */
export function IconoApp({ nombre, href, icono: Icono, insignia }: { nombre: string; href: string; icono: LucideIcon; insignia?: Insignia }) {
  return (
    <Link href={href} className="group flex flex-col items-center gap-1.5 text-center">
      <span className="relative grid aspect-square w-[clamp(64px,19vw,76px)] place-items-center rounded-[22px] border border-violeta-200/70 bg-gradient-to-br from-violeta-50 to-lila-600/80 text-violeta shadow-tarjeta transition group-hover:border-violeta-300 group-active:scale-95">
        <Icono className="h-[clamp(28px,8vw,32px)] w-[clamp(28px,8vw,32px)]" strokeWidth={1.9} aria-hidden />
        <Marca insignia={insignia} />
      </span>
      <span className="max-w-[104px] text-[12px] font-bold leading-tight text-tinta">{nombre}</span>
    </Link>
  );
}

export function Marca({ insignia }: { insignia?: Insignia }) {
  if (!insignia) return null;
  const alerta = insignia.tipo === 'alerta';
  return (
    <span
      className={`absolute -right-1.5 -top-1.5 grid h-[22px] min-w-[22px] place-items-center rounded-full px-1.5 text-[12px] font-extrabold leading-none text-white ring-2 ring-fondo ${alerta ? 'bg-insignia-alerta' : 'bg-insignia'}`}
    >
      <span aria-hidden>{alerta ? '!' : insignia.n > 99 ? '99+' : insignia.n}</span>
      <span className="sr-only">{alerta ? 'Requiere tu atención' : `${insignia.n} pendientes`}</span>
    </span>
  );
}
