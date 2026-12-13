import Link from 'next/link';
import { ArrowRight, Ruler, ShieldCheck, Shirt, Sparkles, Truck, Wallet } from 'lucide-react';
import { CATEGORIAS, ORIGENES_PRENDA, limpiarPreferencias, nombreTipo, tienePreferencias } from '@/lib/catalogo';
import { consultarCatalogo, consultarParaVos, consultarTiendas, consultarTiendasClub, consultarVitrinaTiendas } from '@/lib/consultas';
import { textoBeneficio } from '@/lib/club';
import { obtenerSesion } from '@/lib/sesion';
import { ciudadDelComprador } from '@/lib/ciudad';
import { VitrinaTiendas } from '@/components/TarjetaTienda';
import { GrillaPrendas } from '@/components/TarjetaPrenda';
import { IconoCategoria } from '@/components/IconoCategoria';
import { Figura } from '@/components/Logo';
import { Vacio } from '@/components/ui/Vacio';
import { intercalar, prendasPatrocinadas, servirAnuncios, tiendasPatrocinadas } from '@/lib/anuncios';
import { BannerAds } from '@/components/ads/BannerAds';
import { FilaBeneficios } from '@/components/ui/FilaBeneficios';

export const dynamic = 'force-dynamic';

export default async function Inicio() {
  const [ciudad, sesion] = await Promise.all([
    ciudadDelComprador(),
    process.env.NEXT_PUBLIC_SUPABASE_URL ? obtenerSesion() : Promise.resolve({ user: null, perfil: null }),
  ]);
  // Talles e intereses del perfil (0025): fila "Para vos"
  const prefs = limpiarPreferencias(sesion.perfil);
  // Pasamanos Ads (0065): banner principal, productos patrocinados y tiendas destacadas pagas
  const ctxAds = { departamento: sesion.perfil?.departamento || undefined };
  const [prendasOrg, tiendasCiudad, destacadas, paraVos, tiendasClub, prendasClub, banners, patro, tiendasAds] = await Promise.all([
    consultarCatalogo({ limite: 10 }),
    ciudad ? consultarTiendas({ soloPremium: true, ciudad, limite: 8 }) : Promise.resolve([]),
    consultarTiendas({ soloPremium: true, limite: 8 }),
    consultarParaVos(prefs),
    consultarTiendasClub(),
    consultarCatalogo({ club: true, limite: 10 }),
    servirAnuncios('banner_principal', { ...ctxAds, limite: 3 }),
    prendasPatrocinadas('producto', { ...ctxAds, limite: 2 }),
    tiendasPatrocinadas(ctxAds),
  ]);
  const prendas = intercalar(prendasOrg, patro.prendas, patro.cada).slice(0, Math.max(10, prendasOrg.length));
  // Pasamanos Club (0043): tiendas con beneficio corriendo, destacadas primero
  const clubConBeneficio = tiendasClub.filter((t) => t.beneficios.length > 0).slice(0, 8);
  const prendasConClub = prendasClub.filter((p) => p.club_tipo);
  const resumenPrefs = [...prefs.talles_ropa.map((t) => `Talle ${t}`), ...prefs.talles_calzado, ...prefs.intereses.slice(0, 3).map(nombreTipo)].join(' · ');
  // Tiendas de tu ciudad (Premium); si no sabemos tu ciudad o no hay, las destacadas de todo el país
  const tiendasBase = tiendasCiudad.length ? tiendasCiudad : destacadas;
  // Las tiendas patrocinadas van primero, con su etiqueta
  const tiendas = [...tiendasAds, ...tiendasBase.filter((t) => !tiendasAds.some((a) => a.id === t.id))].slice(0, 8);
  const vitrina = await consultarVitrinaTiendas(tiendas.map((t) => t.id));
  const tituloTiendas = tiendasCiudad.length ? `Tiendas de ${ciudad}` : 'Tiendas destacadas';

  return (
    <div className="contenedor space-y-8 pt-4 md:pt-8">
      {/* Pasamanos Ads: banner principal (rotan hasta 3, o uno exclusivo) */}
      {banners.items.length > 0 && <BannerAds items={banners.items} />}

      {/* Portada: franja promo compacta en degradé lila (estilo 25 Store) */}
      <section className="banner-lila flex items-center gap-4 px-5 py-4 md:px-10 md:py-6">
        <div className="relative z-10 min-w-0 flex-1 pr-20 md:pr-0">
          <h1 className="text-[19px] font-extrabold leading-tight tracking-tight text-violeta-700 md:text-[32px]">
            Moda nueva, outlet y de segunda mano, <span className="text-violeta">en un solo lugar.</span>
          </h1>
          <p className="mt-1 hidden text-sm text-carbon-500 md:block">Pagá protegido: el vendedor cobra cuando recibís tu compra.</p>
          <div className="mt-3 flex flex-wrap gap-2 md:hidden">
            <Link href="/buscar" className="btn-primario h-9 px-4 text-[13px]">
              Explorar <ArrowRight className="h-3.5 w-3.5" />
            </Link>
            <Link href="/vender" className="btn-secundario h-9 bg-white/70 px-4 text-[13px]">Vender</Link>
          </div>
        </div>
        <div className="relative z-10 hidden shrink-0 gap-3 md:flex">
          <Link href="/buscar" className="btn-primario h-11">
            Explorar ahora <ArrowRight className="h-4 w-4" />
          </Link>
          <Link href="/vender" className="btn-secundario h-11 bg-white/70">Empezar a vender</Link>
        </div>
        <span className="pointer-events-none absolute -right-10 top-1/2 grid h-36 w-36 -translate-y-1/2 place-items-center rounded-full bg-violeta-400/25 md:hidden">
          <Figura className="h-auto w-16 opacity-90" />
        </span>
      </section>

      {/* Beneficios */}
      <FilaBeneficios />

      {/* Categorías */}
      <section>
        <div className="sin-scroll -mx-4 flex gap-3 overflow-x-auto px-4 md:mx-0 md:grid md:grid-cols-8 md:px-0">
          {CATEGORIAS.map((c) => (
            <Link key={c.slug} href={`/buscar?categoria=${c.slug}`} className="flex w-[72px] shrink-0 flex-col items-center gap-1.5 md:w-auto">
              <span className="grid h-14 w-14 place-items-center rounded-2xl border border-violeta-100 bg-violeta-50 text-violeta transition hover:bg-lila md:h-16 md:w-16">
                <IconoCategoria slug={c.slug} />
              </span>
              <span className="text-[12px] font-semibold">{c.nombre}</span>
            </Link>
          ))}
        </div>
      </section>

      {/* Nuevo, outlet, segunda mano */}
      <section className="sin-scroll -mx-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:flex-wrap md:px-0">
        {ORIGENES_PRENDA.map((o) => (
          <Link key={o.valor} href={`/buscar?origen=${o.valor}`} className="chip shrink-0">
            {o.nombre}
          </Link>
        ))}
      </section>

      {/* Para vos: según sus talles e intereses */}
      {paraVos.length > 0 && (
        <section>
          <div className="mb-3 flex items-end justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-1.5 text-xl font-extrabold text-tinta">
                <Sparkles className="h-5 w-5" /> Para vos
              </h2>
              {resumenPrefs && <p className="text-[12px] text-carbon-500">{resumenPrefs}</p>}
            </div>
            <Link href="/cuenta/preferencias" className="shrink-0 text-sm font-bold text-violeta">Cambiar →</Link>
          </div>
          <GrillaPrendas prendas={paraVos} dosFilas />
        </section>
      )}
      {sesion.user && !tienePreferencias(prefs) && (
        <Link href="/cuenta/preferencias" className="tarjeta flex items-center gap-3 p-4">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-lila text-violeta">
            <Ruler className="h-5 w-5" />
          </span>
          <span className="flex-1">
            <span className="block font-bold text-violeta">Contanos tu talle</span>
            <span className="block text-[12px] text-carbon-500">Y te mostramos primero lo que te queda y te gusta.</span>
          </span>
          <ArrowRight className="h-5 w-5 text-violeta" />
        </Link>
      )}

      {/* Pasamanos Club */}
      <section className="banner-lila p-5 md:p-7">
        <div className="mb-4 flex items-end justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-1.5 text-xl font-extrabold text-tinta">
              <Sparkles className="h-5 w-5" /> Pasamanos Club
            </h2>
            <p className="text-[13px] text-carbon-500">Gratis: descuentos exclusivos de las Tiendas Club para los socios.</p>
          </div>
          <Link href="/club" className="shrink-0 text-sm font-bold text-violeta">Ver el Club →</Link>
        </div>
        {clubConBeneficio.length > 0 && (
          <div className="sin-scroll -mx-5 mb-4 flex gap-2 overflow-x-auto px-5 md:mx-0 md:flex-wrap md:px-0">
            {clubConBeneficio.map((t) => (
              <Link key={t.vendedor_id} href={`/tienda/${t.slug}`} className="flex shrink-0 items-center gap-2 rounded-2xl bg-white px-3 py-2 shadow-tarjeta">
                <span className="grid h-8 w-8 place-items-center rounded-xl bg-violeta text-sm font-extrabold uppercase text-lila">{t.alias.trim().charAt(0)}</span>
                <span>
                  <span className="block text-[13px] font-bold text-violeta">{t.alias}</span>
                  <span className="block text-[11px] font-bold text-ok">{textoBeneficio(t.beneficios[0])}</span>
                </span>
              </Link>
            ))}
          </div>
        )}
        {prendasConClub.length > 0 ? (
          <GrillaPrendas prendas={prendasConClub} dosFilas />
        ) : (
          <Link href="/club" className="btn-primario h-11 w-full md:w-auto">
            Conocé el Club <ArrowRight className="h-4 w-4" />
          </Link>
        )}
      </section>

      {/* Recién publicados */}
      <section>
        <div className="mb-3 flex items-end justify-between">
          <h2 className="text-xl font-extrabold text-tinta">Recién publicados</h2>
          <Link href="/buscar" className="text-sm font-bold text-violeta">Ver todo →</Link>
        </div>
        {prendas.length ? (
          <>
            {/* Solo dos filas: el resto está en Explorar */}
            <GrillaPrendas prendas={prendas} dosFilas />
            <Link href="/buscar" className="btn-secundario mt-4 h-11 w-full">
              Ver todos los productos <ArrowRight className="h-4 w-4" />
            </Link>
          </>
        ) : (
          <Vacio
            icono={Shirt}
            titulo="Todavía no hay prendas publicadas"
            texto="Sé la primera persona en publicar: ropa nueva, de outlet o que ya no usás."
            accion={{ href: '/vender/publicar', label: 'Publicar una prenda' }}
          />
        )}
      </section>

      {tiendas.length > 0 && (
        <section>
          <div className="mb-3 flex items-end justify-between">
            <div>
              <h2 className="text-xl font-extrabold text-tinta">{tituloTiendas}</h2>
              <p className="text-[12px] text-carbon-500">Negocios y personas verificadas de todo el país</p>
            </div>
            <Link href="/tiendas" className="shrink-0 text-sm font-bold text-violeta">{ciudad ? 'Ver todas →' : 'Elegí tu ciudad →'}</Link>
          </div>
          <VitrinaTiendas tiendas={tiendas} vitrina={vitrina} />
        </section>
      )}

      {/* Confianza */}
      <section className="grid gap-3 md:grid-cols-3">
        {[
          { i: ShieldCheck, t: 'Compra protegida', d: 'Le pagás a Pasamanos. El vendedor cobra cuando recibís la prenda.' },
          { i: Truck, t: 'Te lo llevamos', d: 'Moto Bolt o Uber Envíos si estás en el mismo departamento, o Multienvíos a todo el país: a tu casa o a una de sus 75 sucursales.' },
          { i: Wallet, t: 'Vendé lo que no usás', d: 'Publicás en dos minutos desde el celular y cobrás por transferencia.' },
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
    </div>
  );
}
