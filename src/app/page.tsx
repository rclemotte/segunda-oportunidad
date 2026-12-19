import Link from 'next/link';
import { ArrowRight, Ruler, Store, Target, Zap } from 'lucide-react';
import { limpiarPreferencias, nombreTipo, tienePreferencias } from '@/lib/catalogo';
import {
  consultarCatalogo,
  consultarDestacados,
  consultarCategoriasInicio,
  consultarFotosCategorias,
  consultarParaVos,
  consultarTiendas,
} from '@/lib/consultas';
import { precioConCampana } from '@/lib/campanas';
import { obtenerSesion } from '@/lib/sesion';
import { ciudadDelComprador } from '@/lib/ciudad';
import { crearClienteServidor } from '@/lib/supabase/server';
import { GrillaPrendas } from '@/components/TarjetaPrenda';
import { intercalar, prendasPatrocinadas, servirAnuncios, tiendasPatrocinadas } from '@/lib/anuncios';
import { CarruselPortada } from '@/components/CarruselPortada';
import { FranjaRegistro } from '@/components/FranjaRegistro';
import { FilaBeneficios } from '@/components/ui/FilaBeneficios';
import { CategoriasVisuales } from '@/components/inicio/CategoriasVisuales';
import { ProductosRecientes } from '@/components/inicio/ProductosRecientes';
import { TiendasHistorias } from '@/components/inicio/TiendasHistorias';
import { consultarHistorias } from '@/lib/consultasHistorias';
import { BannerClub, BannerOutlet } from '@/components/inicio/Banners';
import { Confianza } from '@/components/inicio/Confianza';
import { TituloSeccion } from '@/components/inicio/Seccion';
import type { Prenda } from '@/lib/tipos';

export const dynamic = 'force-dynamic';

/** Cada cuántos segundos avanza el carrusel (Admin → Ads → Parámetros). */
async function segundosCarrusel() {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) return 5;
  const { data } = await crearClienteServidor().from('ajustes').select('valor').eq('clave', 'portada_segundos').maybeSingle();
  return data ? Number(data.valor) : 5;
}

/**
 * Portada (rediseño 2.0 de Ángel, 5 pantallas de referencia):
 * carrusel único de anuncios → beneficios → categorías con fotos → filtros rápidos → recién publicados →
 * más recientes → ofertas flash (solo si hay) → Club → sugerencias para vos → tiendas en formato historias →
 * outlet → beneficios y confianza. Todo con datos reales; lo que no tiene datos no se muestra.
 */
export default async function Inicio() {
  const [ciudad, sesion] = await Promise.all([
    ciudadDelComprador(),
    process.env.NEXT_PUBLIC_SUPABASE_URL ? obtenerSesion() : Promise.resolve({ user: null, perfil: null }),
  ]);
  // Talles e intereses del perfil (0025): "Sugerencias para vos"
  const prefs = limpiarPreferencias(sesion.perfil);
  const conPrefs = tienePreferencias(prefs);
  // Pasamanos Ads (0065): banner principal, productos patrocinados y tiendas destacadas pagas
  const ctxAds = { departamento: sesion.perfil?.departamento || undefined };
  const [recientes, outlet, fotosCat, tiendasCiudad, destacadas, paraVos, populares, banners, patro, tiendasAds, segundos, historias, categoriasElegidas] = await Promise.all([
    consultarCatalogo({ limite: 80 }),
    consultarCatalogo({ origen: 'outlet', limite: 10 }),
    consultarFotosCategorias(),
    ciudad ? consultarTiendas({ soloPremium: true, ciudad, limite: 12 }) : Promise.resolve([]),
    consultarTiendas({ soloPremium: true, limite: 12 }),
    conPrefs ? consultarParaVos(prefs, 10) : Promise.resolve([] as Prenda[]),
    consultarDestacados({}, 10),
    servirAnuncios('banner_principal', { ...ctxAds, limite: 3 }),
    prendasPatrocinadas('producto', { ...ctxAds, limite: 2 }),
    tiendasPatrocinadas(ctxAds),
    segundosCarrusel(),
    consultarHistorias(),
    consultarCategoriasInicio(),
  ]);
  const conAnuncios = intercalar(recientes, patro.prendas, patro.cada);

  // Ofertas flash: solo si hay alguna corriendo ahora (si no, la sección no aparece)
  const flash = recientes.filter((p) => precioConCampana(p).tipo === 'flash').slice(0, 10);

  // Mayor descuento real del catálogo que se ve en la portada, para el banner "Hasta −X% OFF" (si es menor a 10%, no se muestra)
  const descuentoMax = Math.max(
    0,
    ...[...recientes, ...outlet].map((p) => {
      const c = precioConCampana(p);
      const antes = c.antes ?? p.precio_original_gs ?? 0;
      return antes > c.precio ? Math.floor((1 - c.precio / antes) * 100) : 0;
    }),
  );

  // Sugerencias: según talles e intereses; sin historial, destacadas y lo más nuevo
  const vistos = new Set(recientes.slice(0, 20).map((p) => p.id));
  const sugerencias = (paraVos.length >= 4 ? paraVos : [...paraVos, ...populares, ...recientes.filter((p) => !vistos.has(p.id))])
    .filter((p, i, arr) => arr.findIndex((x) => x.id === p.id) === i)
    .slice(0, 10);
  const resumenPrefs = [...prefs.talles_ropa.map((t) => `Talle ${t}`), ...prefs.talles_calzado, ...prefs.intereses.slice(0, 3).map(nombreTipo)].join(' · ');

  // Tiendas: las patrocinadas primero; después las de tu ciudad o, si no hay, las de todo el país
  const tiendasBase = tiendasCiudad.length ? tiendasCiudad : destacadas;
  const tiendas = [...tiendasAds, ...tiendasBase.filter((t) => !tiendasAds.some((a) => a.id === t.id))].slice(0, 12);

  return (
    <div className="contenedor space-y-7 pt-3 md:space-y-9 md:pt-8">
      {/* 3 · Carrusel único de anuncios (slides de Pasamanos + Pasamanos Ads con "Patrocinado") */}
      <div className="space-y-3">
        <CarruselPortada anuncios={banners.items} logueado={!!sesion.user} segundos={segundos} fotos={fotosCat} descuento={descuentoMax} />
        {/* 4 · Beneficios */}
        <FilaBeneficios />
      </div>

      {/* 5 · Categorías con fotos reales */}
      <CategoriasVisuales elegidas={categoriasElegidas} />

      {/* 6, 7 y 8 · Filtros rápidos, Recién publicados y Más recientes */}
      <ProductosRecientes prendas={recientes} conAnuncios={conAnuncios} />

      {/* Ofertas flash de las tiendas: se oculta si no hay ninguna activa */}
      {flash.length > 0 && (
        <section>
          <TituloSeccion icono={Zap} titulo="Ofertas flash" sub="Por tiempo limitado" href="/buscar?categoria=ofertas" />
          <GrillaPrendas prendas={flash} dosFilas />
        </section>
      )}

      {/* 9 · Pasamanos Club */}
      <BannerClub />

      {/* 10 · Sugerencias para vos */}
      {sugerencias.length > 0 && (
        <section>
          <TituloSeccion
            icono={Target}
            titulo="Sugerencias para vos"
            sub={conPrefs ? resumenPrefs : undefined}
            href={conPrefs ? '/buscar' : '/buscar?todo=1'}
          />
          <GrillaPrendas prendas={sugerencias} dosFilas />
        </section>
      )}
      {sesion.user && !conPrefs && (
        <Link href="/cuenta/preferencias" className="tarjeta flex items-center gap-3 p-4">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-lila text-violeta">
            <Ruler className="h-5 w-5" />
          </span>
          <span className="flex-1">
            <span className="block font-bold text-violeta">Contanos tu talle</span>
            <span className="block text-[12px] text-carbon-500">Y te sugerimos primero lo que te queda y te gusta.</span>
          </span>
          <ArrowRight className="h-5 w-5 text-violeta" />
        </Link>
      )}

      {/* 11 · Historias de tiendas (24 h, 0072) y tiendas destacadas en el mismo formato */}
      {(tiendas.length > 0 || historias.length > 0) && (
        <section>
          <TituloSeccion
            icono={Store}
            titulo={historias.length ? 'Historias de nuestras tiendas' : tiendasCiudad.length ? `Tiendas de ${ciudad}` : 'Tiendas destacadas'}
            href="/tiendas"
            accion="Ver todas"
          />
          <TiendasHistorias tiendas={tiendas} grupos={historias} />
        </section>
      )}

      {/* 12 · Outlet Pasamanos: banner + productos de outlet con su descuento real */}
      <section className="space-y-4">
        <BannerOutlet />
        {outlet.length > 0 && <GrillaPrendas prendas={outlet} dosFilas conPorcentaje />}
      </section>

      {/* 13 · Beneficios y confianza */}
      <Confianza logueado={!!sesion.user} />

      {/* Visitantes sin cuenta: invitación fija a registrarse */}
      {!sesion.user && <FranjaRegistro />}
    </div>
  );
}
