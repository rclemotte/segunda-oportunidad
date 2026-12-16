import Link from 'next/link';
import { ArrowRight, Crown, Percent, ShoppingBag, Tag } from 'lucide-react';

/** Banner púrpura de Pasamanos Club con corona y botón lima "Conocé el Club". */
export function BannerClub() {
  return (
    <Link href="/club" className="relative flex items-center overflow-hidden rounded-3xl bg-[linear-gradient(115deg,#8458C2_0%,#7543B5_45%,#4A2878_100%)] p-5 text-white shadow-flotante md:p-8">
      <span className="pointer-events-none absolute -right-10 -top-12 h-40 w-40 rounded-full bg-white/10" />
      <div className="relative z-10 max-w-[70%] md:max-w-xl">
        <p className="flex items-center gap-2 text-[21px] font-extrabold leading-tight md:text-3xl">
          <Crown className="h-6 w-6 shrink-0 text-lima md:h-8 md:w-8" strokeWidth={2.4} /> Pasamanos Club
        </p>
        <p className="mt-1.5 text-[13.5px] text-white/85 md:text-base">Accedé a descuentos exclusivos de las Tiendas Club, beneficios y lanzamientos.</p>
        <span className="btn mt-4 h-10 bg-lima px-4 text-[14px] font-extrabold text-tinta shadow-[0_4px_14px_rgba(41,35,51,0.25)] md:h-12 md:px-6">
          Conocé el Club <ArrowRight className="h-4 w-4" />
        </span>
      </div>
      <span aria-hidden className="pointer-events-none absolute -right-4 bottom-4 grid h-28 w-28 rotate-12 place-items-center rounded-full bg-white/10 md:right-10 md:h-40 md:w-40">
        <Crown className="h-16 w-16 text-lima md:h-24 md:w-24" strokeWidth={1.8} />
      </span>
    </Link>
  );
}

/** Banner púrpura de Outlet Pasamanos con botón lima "Ver outlet". */
export function BannerOutlet() {
  return (
    <Link href="/buscar?origen=outlet" className="relative flex items-center overflow-hidden rounded-3xl bg-[linear-gradient(115deg,#7543B5_0%,#5F3497_55%,#4A2878_100%)] p-5 text-white shadow-flotante md:p-8">
      <div className="relative z-10 max-w-[68%] md:max-w-xl">
        <p className="flex items-center gap-2 text-[21px] font-extrabold leading-tight md:text-3xl">
          <Tag className="h-6 w-6 shrink-0 text-lima md:h-8 md:w-8" strokeWidth={2.4} /> Outlet Pasamanos
        </p>
        <p className="mt-1.5 text-[13.5px] text-white/85 md:text-base">Liquidación, últimas unidades y grandes descuentos.</p>
        <span className="btn mt-4 h-10 bg-lima px-4 text-[14px] font-extrabold text-tinta shadow-[0_4px_14px_rgba(41,35,51,0.25)] md:h-12 md:px-6">
          Ver outlet <ArrowRight className="h-4 w-4" />
        </span>
      </div>
      <span aria-hidden className="pointer-events-none absolute -right-2 bottom-3 md:right-12">
        <ShoppingBag className="h-24 w-24 text-violeta-300/70 md:h-36 md:w-36" strokeWidth={1.3} />
        <span className="absolute -bottom-1 -left-8 grid h-16 w-16 rotate-[-8deg] place-items-center rounded-2xl bg-lima text-tinta md:h-20 md:w-20">
          <Percent className="h-8 w-8 md:h-10 md:w-10" strokeWidth={2.6} />
        </span>
      </span>
    </Link>
  );
}
