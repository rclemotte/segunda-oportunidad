import Link from 'next/link';
import { LayoutGrid } from 'lucide-react';

export const PRINCIPALES = [
  { slug: 'mujer', nombre: 'Mujer' },
  { slug: 'hombre', nombre: 'Hombre' },
  { slug: 'ninos', nombre: 'Niños' },
  { slug: 'calzados', nombre: 'Calzados' },
  { slug: 'accesorios', nombre: 'Accesorios' },
  { slug: 'perfumes', nombre: 'Perfumes' },
  { slug: 'relojes', nombre: 'Relojes' },
];

/** Ilustración fija de cada categoría (public/categorias/<slug>.jpg), fotos de Pexels (licencia libre) sobre fondo lila, estilo del mockup de Ángel */
export const ilustracionCategoria = (slug: string) => `/categorias/${slug}.jpg`;

/** Las categorías principales y "Ver todo" (dos filas de 4 en el celular, una de 8 en escritorio), siempre con su foto fija (las fotos elegidas antes en Admin ya no se usan acá). */
export function CategoriasVisuales() {
  return (
    <section aria-label="Categorías" className="mx-auto grid w-full max-w-[340px] grid-cols-4 gap-x-2.5 gap-y-3 md:max-w-none md:grid-cols-8 md:gap-5">
      {PRINCIPALES.map((c) => (
        <Link key={c.slug} href={`/buscar?categoria=${c.slug}`} className="group flex min-w-0 flex-col items-center gap-1.5">
          <span className="relative flex aspect-square w-full overflow-hidden rounded-2xl bg-violeta-100 shadow-tarjeta ring-1 ring-violeta-100 transition group-hover:-translate-y-0.5">
            <img src={ilustracionCategoria(c.slug)} alt="" className="h-full w-full object-cover" />
          </span>
          <span className="max-w-full truncate text-[11px] font-bold text-tinta sm:text-[12px] md:text-[13px]">{c.nombre}</span>
        </Link>
      ))}
      <Link href="/buscar" className="group flex min-w-0 flex-col items-center gap-1.5">
        <span className="grid aspect-square w-full place-items-center rounded-2xl bg-violeta-100 text-violeta shadow-tarjeta ring-1 ring-violeta-100 transition group-hover:-translate-y-0.5">
          <LayoutGrid className="h-1/3 w-1/3" strokeWidth={1.75} />
        </span>
        <span className="max-w-full truncate text-[11px] font-bold text-tinta sm:text-[12px] md:text-[13px]">Ver todo</span>
      </Link>
    </section>
  );
}
