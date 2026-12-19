import Link from 'next/link';
import { urlFoto } from '@/lib/storage';

export const PRINCIPALES = [
  { slug: 'mujer', nombre: 'Mujer' },
  { slug: 'hombre', nombre: 'Hombre' },
  { slug: 'ninos', nombre: 'Niños' },
  { slug: 'calzados', nombre: 'Calzados' },
  { slug: 'accesorios', nombre: 'Accesorios' },
];

/** Ilustración fija de cada categoría (public/categorias/<slug>.jpg), fotos de Pexels (licencia libre) sobre fondo lila, estilo del mockup de Ángel */
export const ilustracionCategoria = (slug: string) => `/categorias/${slug}.jpg`;

/**
 * Cinco categorías principales: la foto que eligió el admin (0076) o, si no eligió, la ilustración de la categoría.
 * Las fotos automáticas del catálogo ya no se usan acá (sí en el carrusel de la portada).
 */
export function CategoriasVisuales({ elegidas }: { elegidas: Record<string, string[]> }) {
  return (
    <section aria-label="Categorías" className="mx-auto grid w-full max-w-2xl grid-cols-5 gap-2.5 md:gap-4">
      {PRINCIPALES.map((c) => {
        const f = elegidas[c.slug] ?? [];
        return (
          <Link key={c.slug} href={`/buscar?categoria=${c.slug}`} className="group flex min-w-0 flex-col items-center gap-1.5">
            <span className="relative flex aspect-square w-full overflow-hidden rounded-2xl bg-violeta-100 shadow-tarjeta ring-1 ring-violeta-100 transition group-hover:-translate-y-0.5">
              {f.length === 0 ? (
                <img src={ilustracionCategoria(c.slug)} alt="" className="h-full w-full object-cover" />
              ) : (
                f.map((x) => <img key={x} src={urlFoto(x)} alt="" loading="lazy" className="h-full min-w-0 flex-1 object-cover" />)
              )}
            </span>
            <span className="max-w-full truncate text-[11.5px] font-bold text-tinta sm:text-[12.5px] md:text-sm">{c.nombre}</span>
          </Link>
        );
      })}
    </section>
  );
}
