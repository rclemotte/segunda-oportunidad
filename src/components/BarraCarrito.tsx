'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ShoppingBag } from 'lucide-react';
import { gs } from '@/lib/format';
import { useTienda } from './TiendaProvider';

/** Páginas donde la persona está mirando prendas: ahí la barra la lleva al carrito. */
export function esRutaDeCompra(ruta: string) {
  return ruta === '/' || ['/buscar', '/prenda/', '/tienda/', '/tiendas', '/favoritos', '/club'].some((r) => ruta.startsWith(r));
}

/** Total, cantidad de prendas y botón "Ver carrito". */
export function ResumenCarrito() {
  const { carrito } = useTienda();
  const total = carrito.reduce((s, i) => s + i.precio_gs, 0);
  return (
    <div className="flex items-center gap-4">
      <div className="shrink-0 leading-tight" aria-live="polite">
        <p className="text-[19px] font-extrabold text-tinta">{gs(total)}</p>
        <p className="text-[12.5px] text-carbon-500">{carrito.length === 1 ? '1 prenda' : `${carrito.length} prendas`}</p>
      </div>
      <Link href="/carrito" className="btn-primario h-12 flex-1 rounded-full text-[15px]">
        <ShoppingBag className="h-5 w-5" /> Ver carrito
      </Link>
    </div>
  );
}

/**
 * Barra fija "Ver carrito": aparece al agregar la primera prenda, justo arriba del menú del celular.
 * En la ficha no se muestra: ahí la barra de compra (BotonComprar) hace lo mismo.
 */
export function BarraCarrito() {
  const ruta = usePathname();
  const { carrito, listo } = useTienda();
  if (!listo || carrito.length === 0 || !esRutaDeCompra(ruta) || ruta.startsWith('/prenda/')) return null;
  return (
    <div className="fixed inset-x-0 bottom-0 z-30 md:inset-x-auto md:bottom-5 md:left-1/2 md:w-[460px] md:-translate-x-1/2">
      <div className="rounded-t-3xl border-t border-violeta-100 bg-white px-4 pb-[calc(104px+env(safe-area-inset-bottom))] pt-3 shadow-[0_-6px_20px_rgba(41,35,51,0.12)] md:rounded-3xl md:border md:pb-3 md:shadow-flotante">
        <ResumenCarrito />
      </div>
    </div>
  );
}
