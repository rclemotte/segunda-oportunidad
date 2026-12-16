import Link from 'next/link';
import { ChevronRight, MessageCircleHeart, Percent, Recycle, ShieldCheck, Truck, Users } from 'lucide-react';

const TARJETAS = [
  { i: ShieldCheck, t: 'Compra protegida', d: 'Tu dinero está seguro. El vendedor cobra cuando recibís la prenda.', href: '/como-funciona' },
  { i: Truck, t: 'Envíos nacionales', d: 'Moto Bolt, Uber Envíos o Multienvíos a todo el país.', href: '/como-funciona' },
  { i: Percent, t: 'Ahorrá más', d: 'Outlet, liquidaciones y descuentos por combo.', href: '/buscar?categoria=ofertas' },
  { i: Recycle, t: 'Moda sustentable', d: 'Dale una segunda vida a la ropa.', href: '/como-funciona' },
];

/** Beneficios y confianza al final de la portada: cada tarjeta lleva a "conocer más". */
export function Confianza({ logueado }: { logueado: boolean }) {
  return (
    <section aria-label="Por qué Pasamanos" className="grid gap-2.5 md:grid-cols-2 lg:grid-cols-5">
      {TARJETAS.map(({ i: I, t, d, href }) => (
        <Link key={t} href={href} className="tarjeta flex items-center gap-3 p-4 transition hover:shadow-flotante">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-lavanda text-violeta">
            <I className="h-5 w-5" strokeWidth={2.3} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[14.5px] font-extrabold text-violeta">{t}</span>
            <span className="block text-[12.5px] leading-snug text-carbon-500">{d}</span>
          </span>
          <ChevronRight className="h-5 w-5 shrink-0 text-violeta-400" />
        </Link>
      ))}
      <Link
        href={logueado ? '/club' : '/registro'}
        className="flex items-center gap-3 rounded-tarjeta bg-[linear-gradient(115deg,#8458C2_0%,#7543B5_55%,#5F3497_100%)] p-4 text-white shadow-tarjeta md:col-span-2 lg:col-span-1"
      >
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-white/15">
          <Users className="h-5 w-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[14.5px] font-extrabold">Sumate a la comunidad</span>
          <span className="block text-[12.5px] leading-snug text-white/85">Recibí novedades, ofertas y beneficios exclusivos.</span>
        </span>
        <MessageCircleHeart className="h-6 w-6 shrink-0 text-lima" />
      </Link>
    </section>
  );
}
