'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Check, ShoppingBag, Tag } from 'lucide-react';
import { siguienteEscalon, tieneDescuento, type Escalones } from '@/lib/descuentos';
import { useTienda } from '@/components/TiendaProvider';
import type { ItemCarrito } from '@/lib/tipos';

export function BotonComprar({
  prenda,
  disponible,
  esMia,
  estado,
  escalones,
  tienda,
}: {
  prenda: ItemCarrito;
  disponible: boolean;
  esMia: boolean;
  estado: string;
  /** Descuento por cantidad de la tienda (0026): se muestra justo arriba del botón */
  escalones?: Escalones;
  /** Link a la tienda, para sumar otra prenda */
  tienda?: string | null;
}) {
  const { agregar, enCarrito, carrito } = useTienda();
  const router = useRouter();
  const yaEsta = enCarrito(prenda.id);

  let contenido: React.ReactNode;
  if (esMia) {
    contenido = (
      <Link href="/vender/prendas" className="btn-secundario w-full">
        Es tu prenda · Ver mis prendas
      </Link>
    );
  } else if (!disponible) {
    contenido = (
      <button disabled className="btn w-full bg-carbon/10 text-carbon-500">
        {estado === 'reservada' ? 'Reservada por otra persona' : estado === 'vendida' ? 'Ya se vendió' : 'No disponible por ahora'}
      </button>
    );
  } else if (yaEsta) {
    contenido = (
      <Link href="/carrito" className="btn-primario w-full">
        <Check className="h-5 w-5" /> En tu carrito · Ir a pagar
      </Link>
    );
  } else {
    contenido = (
      <button
        className="btn-primario w-full"
        onClick={() => {
          agregar(prenda);
          router.refresh();
        }}
      >
        <ShoppingBag className="h-5 w-5" /> Agregar al carrito
      </button>
    );
  }

  // Cuántas prendas de esta tienda ya tiene en el carrito y qué gana sumando otra
  const deLaTienda = carrito.filter((i) => i.vendedor_id === prenda.vendedor_id).length + (yaEsta ? 0 : 1);
  const proximo = siguienteEscalon(escalones, deLaTienda);
  const aviso =
    !esMia && disponible && tieneDescuento(escalones) ? (
      <p className="mb-2 flex items-center gap-1.5 rounded-2xl bg-lima px-3 py-2 text-[12.5px] font-bold text-violeta shadow-tarjeta">
        <Tag className="h-4 w-4 shrink-0" />
        <span className="flex-1">
          {yaEsta && proximo ? (
            <>
              {proximo.faltan === 1
                ? `Agregá otra prenda de esta tienda y obtené ${proximo.pct}% OFF en ella`
                : `Sumá ${proximo.faltan} prendas más de esta tienda: la ${proximo.posicion}ª tiene ${proximo.pct}% OFF`}
              {tienda && (
                <>
                  {' · '}
                  <Link href={tienda} className="underline">Ver la tienda</Link>
                </>
              )}
            </>
          ) : (
            <>Llevá más de esta tienda y ahorrá hasta {Math.max(escalones!.pct_2, escalones!.pct_3, escalones!.pct_4 ?? 0)}% OFF</>
          )}
        </span>
      </p>
    ) : null;

  return (
    <>
      <div className="hidden md:block">
        {aviso}
        {contenido}
      </div>
      <div className="fixed inset-x-0 bottom-[92px] z-30 px-4 md:hidden">
        {aviso}
        {contenido}
      </div>
    </>
  );
}
