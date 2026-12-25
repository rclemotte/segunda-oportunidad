'use client';

import { usePathname } from 'next/navigation';
import { Heart, Home, Plus, Search, User } from 'lucide-react';
import { BarraApp } from './BarraApp';

const ITEMS = [
  { href: '/', label: 'Inicio', icono: Home },
  { href: '/buscar', label: 'Explorar', icono: Search },
  { href: '/vender/publicar', label: 'Vender', icono: Plus, central: true },
  { href: '/favoritos', label: 'Favoritos', icono: Heart },
  { href: '/cuenta', label: 'Mi perfil', icono: User },
];

/** Menú inferior del celular. Administración y Logística tienen el suyo. */
export function BarraInferior() {
  const ruta = usePathname();
  if (ruta.startsWith('/admin') || ruta.startsWith('/logistica') || ruta.startsWith('/transportadora') || ruta.startsWith('/checkout')) return null;

  return (
    <BarraApp
      titulo="Menú principal"
      items={ITEMS.map((x) => ({ ...x, activo: x.href === '/' ? ruta === '/' : ruta.startsWith(x.href) }))}
    />
  );
}
