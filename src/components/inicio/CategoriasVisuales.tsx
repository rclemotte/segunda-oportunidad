import Link from 'next/link';

export const PRINCIPALES = [
  { slug: 'mujer', nombre: 'Mujer' },
  { slug: 'hombre', nombre: 'Hombre' },
  { slug: 'ninos', nombre: 'Niños' },
  { slug: 'calzados', nombre: 'Calzados' },
  { slug: 'accesorios', nombre: 'Accesorios' },
];

/** Ilustración fija de cada categoría (public/categorias/<slug>.jpg), fotos de Pexels (licencia libre) sobre fondo lila, estilo del mockup de Ángel */
export const ilustracionCategoria = (slug: string) => `/categorias/${slug}.jpg`;

/** Cinco categorías principales, siempre con su foto fija (las fotos elegidas antes en Admin ya no se usan acá). */
export function CategoriasVisuales() {
  return (
    <section aria-label="Categorías" className="mx-auto grid w-full max-w-[340px] grid-cols-5 gap-2.5 md:max-w-none md:gap-5">
      {PRINCIPALES.map((c) => (
        <Link key={c.slug} href={`/buscar?categoria=${c.slug}`} className="group flex min-w-0 flex-col items-center gap-1.5">
          <span className="relative flex aspect-square w-full overflow-hidden rounded-2xl bg-violeta-100 shadow-tarjeta ring-1 ring-violeta-100 transition group-hover:-translate-y-0.5">
            <img src={ilustracionCategoria(c.slug)} alt="" className="h-full w-full object-cover" />
          </span>
          <span className="max-w-full truncate text-[11px] font-bold text-tinta sm:text-[12px] md:text-[13px]">{c.nombre}</span>
        </Link>
      ))}
    </section>
  );
}
