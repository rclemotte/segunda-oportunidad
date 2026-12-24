'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Heart, Home, Plus, Search, User } from 'lucide-react';

const ITEMS = [
  { href: '/', label: 'Inicio', icono: Home },
  { href: '/buscar', label: 'Explorar', icono: Search },
  { href: '/vender/publicar', label: 'Vender', icono: Plus, central: true },
  { href: '/favoritos', label: 'Favoritos', icono: Heart },
  { href: '/cuenta', label: 'Mi perfil', icono: User },
];

/**
 * Menú inferior del celular (rediseño 2.0 de Ángel): fondo en degradado púrpura profundo, íconos y textos blancos,
 * bordes redondeados arriba, fijo abajo y el botón Vender lima más grande en el centro.
 * El `main` del layout y el pie dejan lugar abajo (con el área segura del celular) para que nunca tape contenido.
 */
export function BarraInferior() {
  const ruta = usePathname();
  if (ruta.startsWith('/admin') || ruta.startsWith('/logistica') || ruta.startsWith('/transportadora') || ruta.startsWith('/checkout')) return null;

  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-40 rounded-t-[26px] bg-degrade-barra shadow-[0_-6px_24px_rgba(51,7,106,0.28)] md:hidden"
      aria-label="Menú principal"
    >
      {/* El fondo ocupa todo el ancho; los accesos no se separan de más en pantallas anchas */}
      <div className="mx-auto flex max-w-lg items-end justify-between pl-[max(env(safe-area-inset-left),8px)] pr-[max(env(safe-area-inset-right),8px)] pb-[max(env(safe-area-inset-bottom),8px)] pt-2">
        {ITEMS.map(({ href, label, icono: Icono, central }) => {
          const activo = href === '/' ? ruta === '/' : ruta.startsWith(href);
          if (central) {
            return (
              <Link key={href} href={href} className="-mt-9 flex w-16 flex-col items-center gap-1">
                <span className="grid h-[62px] w-[62px] place-items-center rounded-full bg-lima text-violeta-800 shadow-[0_8px_20px_rgba(198,243,15,0.35)] ring-[5px] ring-[#4A1679]">
                  <Icono className="h-8 w-8" strokeWidth={2.8} />
                </span>
                <span className="text-[11px] font-bold text-white">{label}</span>
              </Link>
            );
          }
          return (
            <Link
              key={href}
              href={href}
              aria-current={activo ? 'page' : undefined}
              className={`flex w-14 flex-col items-center gap-0.5 py-1 ${activo ? 'text-white' : 'text-white/75'}`}
            >
              <span className={`grid h-8 w-11 place-items-center rounded-xl ${activo ? 'bg-white/20' : ''}`}>
                <Icono className="h-[22px] w-[22px]" strokeWidth={activo ? 2.5 : 2} fill={activo && href === '/' ? 'currentColor' : 'none'} />
              </span>
              <span className={`text-[11px] ${activo ? 'font-bold' : 'font-semibold'}`}>{label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
