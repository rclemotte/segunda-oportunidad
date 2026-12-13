import Link from 'next/link';
import { ArrowRight, BadgeCheck, Coins, Gift, MapPin, ShoppingBag, Sparkles, Store } from 'lucide-react';
import { consultarCatalogo, consultarTiendasClub } from '@/lib/consultas';
import { obtenerSesion } from '@/lib/sesion';
import { alcanceBeneficio, textoBeneficio } from '@/lib/club';
import { nombreCategoria } from '@/lib/catalogo';
import { gs } from '@/lib/format';
import { GrillaPrendas } from '@/components/TarjetaPrenda';
import { SelloClub } from '@/components/SelloClub';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Pasamanos Club' };

const ATAJOS = [
  { href: '/buscar?club=1&categoria=mujer', t: 'Mujer' },
  { href: '/buscar?club=1&categoria=hombre', t: 'Hombre' },
  { href: '/buscar?club=1&categoria=ninos', t: 'Niños' },
  { href: '/buscar?club=1&categoria=calzados', t: 'Calzados' },
  { href: '/buscar?club=1&categoria=accesorios', t: 'Accesorios' },
  { href: '/buscar?club=1&club_min=10', t: '10% o más' },
  { href: '/buscar?club=1&club_min=20', t: '20% o más' },
];

/** Página de Pasamanos Club (0043): qué es, Tiendas Club con sus beneficios y productos participantes */
export default async function Club({ searchParams }: { searchParams?: { invita?: string } }) {
  const [sesion, tiendas, prendas, anticipadas] = await Promise.all([
    process.env.NEXT_PUBLIC_SUPABASE_URL ? obtenerSesion() : Promise.resolve({ user: null, perfil: null }),
    consultarTiendasClub(),
    consultarCatalogo({ club: true, limite: 20 }),
    consultarCatalogo({ club: true, anticipado: true, limite: 12 }),
  ]);
  const socio = (sesion.perfil as { club_socio?: boolean } | null)?.club_socio === true;
  const conBeneficio = prendas.filter((p) => p.club_tipo);
  const resto = prendas.filter((p) => !p.club_tipo);

  return (
    <div className="contenedor space-y-8 pt-4 md:pt-8">
      {searchParams?.invita && (
        <Link href={sesion.user ? '/cuenta/club' : '/registro'} className="flex items-center gap-3 rounded-2xl bg-lila px-4 py-3 text-violeta">
          <Gift className="h-5 w-5 shrink-0" />
          <span className="text-[13px]">
            <b>Una amiga te invitó a Pasamanos (código {searchParams.invita.slice(0, 20)}).</b>{' '}
            {sesion.user ? 'Cargá su código en Mi Club antes de tu primera compra.' : 'Registrate y cargá su código en Mi Club antes de tu primera compra.'} Los premios llegan con tu
            primera compra.
          </span>
        </Link>
      )}
      <section className="relative overflow-hidden rounded-[28px] bg-degrade-violeta px-6 py-8 text-white md:px-12 md:py-12">
        <div className="relative z-10 max-w-xl">
          <p className="flex items-center gap-2 text-sm font-bold text-lila">
            <Sparkles className="h-4 w-4" /> Pasamanos Club
          </p>
          <h1 className="mt-2 text-[28px] font-extrabold leading-tight tracking-tight md:text-4xl">
            Descuentos exclusivos en las Tiendas Club. <span className="text-lila">Gratis.</span>
          </h1>
          <p className="mt-3 text-sm text-white/75 md:text-base">
            Unite sin costo y comprá con beneficios que solo tienen los socios. Se suman a Pasamanos Multiplica cuando la tienda lo permite.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            {socio ? (
              <>
                <span className="btn h-11 bg-white/15 text-white">
                  <BadgeCheck className="h-4 w-4 text-lila" /> Ya sos socio
                </span>
                <Link href="/cuenta/club" className="btn-acento h-11">
                  Mi Club <ArrowRight className="h-4 w-4" />
                </Link>
              </>
            ) : (
              <Link href={sesion.user ? '/cuenta/club' : '/registro?next=/cuenta/club'} className="btn-acento h-11">
                Unirme gratis <ArrowRight className="h-4 w-4" />
              </Link>
            )}
            <Link href="/buscar?club=1" className="btn h-11 border border-white/30 text-white hover:bg-white/10">
              Ver productos Club
            </Link>
          </div>
        </div>
        <Sparkles className="absolute -bottom-6 -right-6 h-48 w-48 text-white/10 md:right-10 md:top-1/2 md:h-56 md:w-56 md:-translate-y-1/2" />
      </section>

      <section className="grid gap-3 md:grid-cols-3">
        {[
          { i: Gift, t: 'Unite gratis', d: 'Desde tu cuenta, en un toque. No hay membresía paga.' },
          { i: ShoppingBag, t: 'Comprá en Tiendas Club', d: 'Buscá el sello Tienda Club: el descuento se aplica solo en el carrito.' },
          { i: Coins, t: 'Envíos y puntos', d: 'Envíos que pagan las tiendas y puntos de cashback: 1 punto = Gs. 1 para tu próxima compra en esa tienda.' },
        ].map(({ i: I, t, d }) => (
          <div key={t} className="tarjeta flex gap-3 p-5">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-lavanda text-violeta">
              <I className="h-5 w-5" />
            </span>
            <div>
              <p className="font-bold text-violeta">{t}</p>
              <p className="text-sm text-carbon-500">{d}</p>
            </div>
          </div>
        ))}
      </section>

      <section className="sin-scroll -mx-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:flex-wrap md:px-0">
        {ATAJOS.map((a) => (
          <Link key={a.href} href={a.href} className="chip shrink-0 bg-white font-bold text-violeta">
            {a.t}
          </Link>
        ))}
      </section>

      <section>
        <div className="mb-3 flex items-end justify-between">
          <h2 className="text-xl font-extrabold text-tinta">Tiendas Club</h2>
          <span className="text-[12px] text-carbon-500">{tiendas.length} {tiendas.length === 1 ? 'tienda' : 'tiendas'}</span>
        </div>
        {tiendas.length ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {tiendas.map((t) => (
              <Link key={t.vendedor_id} href={`/tienda/${t.slug}`} className="tarjeta flex flex-col gap-3 p-4 transition hover:bg-lavanda/40">
                <div className="flex items-center gap-3">
                  <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-violeta text-lg font-extrabold uppercase text-lila">
                    {t.alias.trim().charAt(0) || <Store className="h-5 w-5" />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1 truncate font-bold text-violeta">
                      {t.alias}
                      {t.verificada && <BadgeCheck className="h-4 w-4 shrink-0 text-ok" aria-label="Vendedor verificado" />}
                    </p>
                    <p className="flex items-center gap-1 text-[12px] text-carbon-500">
                      <MapPin className="h-3 w-3" /> {t.ciudad} · {t.prendas_activas} productos
                    </p>
                  </div>
                  {t.destacada ? <span className="shrink-0 rounded-full bg-lila px-2 py-0.5 text-[11px] font-bold text-violeta">Destacada</span> : <SelloClub chico />}
                </div>
                {t.beneficios.length ? (
                  <ul className="space-y-1">
                    {t.beneficios.slice(0, 3).map((b) => (
                      <li key={b.id} className="rounded-xl bg-fondo px-3 py-2 text-[13px]">
                        <b className="text-ok">{textoBeneficio(b)}</b>
                        <span className="text-carbon-500">
                          {' '}
                          · {alcanceBeneficio(b, nombreCategoria)}
                          {b.tope_gs ? ` · tope ${gs(b.tope_gs)}` : ''}
                          {b.acumula_multiplica && (b.tipo === 'pct' || b.tipo === 'monto') ? ' · se suma a Multiplica' : ''}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[12px] text-carbon-500">Pronto con beneficios para socios.</p>
                )}
              </Link>
            ))}
          </div>
        ) : (
          <div className="tarjeta p-5 text-sm text-carbon-500">
            Estamos sumando las primeras Tiendas Club. ¿Tenés una tienda con Plan Profesional?{' '}
            <Link href="/vender/club" className="font-bold text-violeta underline">
              Pedí la entrada
            </Link>
          </div>
        )}
      </section>

      {anticipadas.length > 0 && (
        <section>
          <div className="mb-3 flex items-end justify-between">
            <div>
              <h2 className="text-xl font-extrabold text-tinta">Acceso anticipado</h2>
              <p className="text-sm text-carbon-500">Recién llegadas que por ahora solo pueden comprar los socios.</p>
            </div>
            <Link href="/buscar?club=1&anticipado=1" className="text-sm font-bold text-violeta">Ver todo →</Link>
          </div>
          <GrillaPrendas prendas={anticipadas} />
        </section>
      )}
      {conBeneficio.length > 0 && (
        <section>
          <div className="mb-3 flex items-end justify-between">
            <h2 className="text-xl font-extrabold text-tinta">Con descuento para socios</h2>
            <Link href="/buscar?club=1" className="text-sm font-bold text-violeta">Ver todo →</Link>
          </div>
          <GrillaPrendas prendas={conBeneficio} />
        </section>
      )}
      {resto.length > 0 && (
        <section>
          <h2 className="mb-3 text-xl font-extrabold text-tinta">Más de las Tiendas Club</h2>
          <GrillaPrendas prendas={resto} dosFilas />
        </section>
      )}

      <p className="pb-4 text-center text-[13px] text-carbon-500">
        Los beneficios los ofrece y paga cada tienda.{' '}
        <Link href="/club/condiciones" className="font-bold text-violeta underline">
          Condiciones del Club
        </Link>
      </p>
    </div>
  );
}
