import Link from 'next/link';
import { SearchX, Sparkles, X } from 'lucide-react';
import { MEDIDAS_ESPECIALES, pideGenero, talleValido, CATEGORIAS, COLORES, GENEROS_CALZADO, TIPOS_DESTACADOS, nombreCategoria, nombreEstadoPrenda, nombreOrigen, nombreTipo, limpiarPreferencias, tallesPara, tienePreferencias, tiposPara, textoTalle } from '@/lib/catalogo';
import { consultarCatalogo, consultarDestacados, consultarMarcas, consultarParaVos, consultarTiendasClub } from '@/lib/consultas';
import { TarjetaPrenda } from '@/components/TarjetaPrenda';
import { obtenerSesion } from '@/lib/sesion';
import { gs } from '@/lib/format';
import { GrillaPrendas } from '@/components/TarjetaPrenda';
import { Vacio } from '@/components/ui/Vacio';
import { BuscadorMovil } from './BuscadorMovil';
import { PanelFiltros } from './PanelFiltros';
import { armarUrl, sinValor, unir, valores, type ParamsBusqueda } from './filtros';
import { intercalar, prendasPatrocinadas, servirAnuncios } from '@/lib/anuncios';
import { BannerAds } from '@/components/ads/BannerAds';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Explorar' };

export default async function Buscar({ searchParams }: { searchParams: ParamsBusqueda }) {
  const sp = searchParams;
  const categoria = sp.categoria ?? '';
  const tipos = tiposPara(categoria);
  // Un tipo que no corresponde a la categoría elegida se ignora (p. ej. "jean" en Calzados)
  const tipo = sp.tipo && tipos.some((t) => t.valor === sp.tipo) ? sp.tipo : undefined;
  // Mujer / Hombre / Niños solo aplica a Calzados, Perfumes y Relojes
  const genero = pideGenero(categoria) && (sp.genero === 'mujer' || sp.genero === 'hombre' || sp.genero === 'ninos') ? sp.genero : undefined;
  // Pasamanos Club (0043): solo Tiendas Club, con % mínimo y ciudad
  const club = sp.club === '1';
  const clubMin = club && sp.club_min && /^\d{1,2}$/.test(sp.club_min) ? sp.club_min : undefined;
  const anticipado = club && sp.anticipado === '1';
  const actual: ParamsBusqueda = { ...sp, tipo, genero, club: club ? '1' : undefined, club_min: clubMin, anticipado: anticipado ? '1' : undefined };
  // Sin categoría la lista completa es muy larga: atajos con los más buscados (y el elegido, si no está)
  const mezclado = ['', 'premium', 'ofertas'].includes(categoria);
  const tiposVisibles = mezclado ? tipos.filter((t) => TIPOS_DESTACADOS.includes(t.valor) || t.valor === tipo) : tipos;

  // Con talles e intereses cargados y sin filtros, Explorar muestra primero lo de su talle y lo que le interesa
  const sinFiltros = !['q', 'vendedor', 'categoria', 'tipo', 'marca', 'talle', 'color', 'estado', 'origen', 'sin_detalles', 'min', 'max', 'orden', 'club', 'ciudad'].some((k) => sp[k as keyof ParamsBusqueda]);
  const perfil = process.env.NEXT_PUBLIC_SUPABASE_URL ? (await obtenerSesion()).perfil : null;
  const prefs = limpiarPreferencias(perfil);
  const conPerfil = sinFiltros && tienePreferencias(prefs);
  const modoParaVos = conPerfil && sp.todo !== '1';

  // Franja de destacados: sin búsqueda de texto ni filtros finos, solo por categoría y tipo
  const conFranja = !['q', 'vendedor', 'marca', 'talle', 'color', 'estado', 'origen', 'sin_detalles', 'min', 'max', 'orden', 'club', 'ciudad'].some((k) => sp[k as keyof ParamsBusqueda]);
  // Pasamanos Ads (0065): con búsqueda de texto salen los de "Primeros en la búsqueda"; si no, los productos patrocinados
  const ctxAds = { categoria: categoria && !['premium', 'ofertas'].includes(categoria) ? categoria : undefined, departamento: perfil?.departamento || undefined };
  const [todas, marcas, paraVos, destacados, tiendasClub, patro, bannerCat] = await Promise.all([
    consultarCatalogo({
      q: sp.q,
      vendedor: sp.vendedor && /^[0-9a-f-]{36}$/i.test(sp.vendedor) ? sp.vendedor : undefined,
      categoria: sp.categoria,
      tipo,
      marca: sp.marca,
      talle: sp.talle,
      color: sp.color,
      estado: sp.estado,
      origen: sp.origen,
      genero,
      sinDetalles: sp.sin_detalles === '1',
      precioMin: sp.min ? Number(sp.min) : undefined,
      precioMax: sp.max ? Number(sp.max) : undefined,
      orden: (sp.orden as 'recientes' | 'menor' | 'mayor') ?? 'recientes',
      club,
      clubMinPct: clubMin ? Number(clubMin) : undefined,
      anticipado,
      ciudad: sp.ciudad,
      limite: 200,
    }),
    consultarMarcas(sp.categoria),
    modoParaVos ? consultarParaVos(prefs, 60) : Promise.resolve([]),
    conFranja ? consultarDestacados({ categoria: sp.categoria, tipo }) : Promise.resolve([]),
    club ? consultarTiendasClub() : Promise.resolve([]),
    club || sp.vendedor ? Promise.resolve({ cada: 6, prendas: [] }) : sp.q ? prendasPatrocinadas('busqueda', { ...ctxAds, busqueda: sp.q, limite: 4 }) : prendasPatrocinadas('producto', { ...ctxAds, limite: 6 }),
    ctxAds.categoria ? servirAnuncios('banner_categoria', { ...ctxAds, limite: 3 }) : Promise.resolve({ cada: 6, items: [] }),
  ]);
  const ciudadesClub = Array.from(new Set(tiendasClub.map((t) => t.ciudad).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'es'));
  // Modo "Para vos": lo suyo primero y, si es poco, el resto debajo
  const ids = new Set(paraVos.map((p) => p.id));
  const resto = modoParaVos ? todas.filter((p) => !ids.has(p.id)) : [];
  const organicas = modoParaVos ? paraVos : todas;
  const prendas = intercalar(organicas, patro.prendas, patro.cada);

  const titulo = sp.q
    ? `“${sp.q}”`
    : [club ? 'Pasamanos Club' : null, tipo ? nombreTipo(tipo) : null, sp.categoria ? nombreCategoria(sp.categoria) + (genero ? ` de ${genero === 'ninos' ? 'niños' : genero}` : '') : null, valores(sp.marca).join(', ')].filter(Boolean).join(' · ') || 'Explorar';

  // Filtros aplicados desde el panel, para mostrarlos como pastillas que se pueden quitar
  const pastillas: { texto: string; quitar: Partial<ParamsBusqueda> }[] = [];
  if (sp.vendedor) pastillas.push({ texto: tiendasClub.find((t) => t.vendedor_id === sp.vendedor)?.alias ?? 'De un mismo vendedor', quitar: { vendedor: undefined } });
  if (sp.ciudad) pastillas.push({ texto: sp.ciudad, quitar: { ciudad: undefined } });
  // Con varias opciones elegidas en un filtro, una pastilla por opción (cada una se quita sola)
  valores(sp.marca).forEach((m) => pastillas.push({ texto: m, quitar: { marca: sinValor(sp.marca, m) } }));
  valores(sp.talle).forEach((t) => pastillas.push({ texto: textoTalle(t), quitar: { talle: sinValor(sp.talle, t) } }));
  valores(sp.color).forEach((c) => pastillas.push({ texto: COLORES.find((x) => x.valor === c)?.nombre ?? c, quitar: { color: sinValor(sp.color, c) } }));
  valores(sp.origen).forEach((o) => pastillas.push({ texto: nombreOrigen(o), quitar: { origen: sinValor(sp.origen, o) } }));
  valores(sp.estado).forEach((e) => pastillas.push({ texto: nombreEstadoPrenda(e, categoria), quitar: { estado: sinValor(sp.estado, e) } }));
  if (sp.sin_detalles === '1') pastillas.push({ texto: 'Sin detalles', quitar: { sin_detalles: undefined } });
  if (sp.min || sp.max) {
    const texto = sp.min && sp.max ? `${gs(Number(sp.min))} a ${gs(Number(sp.max))}` : sp.min ? `Desde ${gs(Number(sp.min))}` : `Hasta ${gs(Number(sp.max))}`;
    pastillas.push({ texto, quitar: { min: undefined, max: undefined } });
  }
  if (sp.orden === 'menor' || sp.orden === 'mayor') pastillas.push({ texto: sp.orden === 'menor' ? 'Menor precio' : 'Mayor precio', quitar: { orden: undefined } });
  const activosPanel = pastillas.length;

  return (
    <div className="contenedor pt-4 md:pt-8">
      <BuscadorMovil inicial={sp.q ?? ''} />

      <h1 className="mb-3 text-2xl font-extrabold text-tinta">{titulo}</h1>

      <div className="space-y-2.5">
        <FilaChips>
          <Chip href={armarUrl(actual, { categoria: undefined, genero: undefined, talle: undefined, tipo: undefined, marca: undefined })} activo={!sp.categoria}>Todo</Chip>
          {CATEGORIAS.map((c) => (
            <Chip
              key={c.slug}
              href={armarUrl(actual, {
                categoria: c.slug,
                genero: pideGenero(c.slug) ? genero : undefined,
                // Talle y tipo dependen de la categoría: se conservan solo si siguen valiendo
                talle: unir(valores(sp.talle).filter((t) => talleValido(c.slug, t))),
                tipo: tipo && tiposPara(c.slug).some((t) => t.valor === tipo) ? tipo : undefined,
              })}
              activo={sp.categoria === c.slug}
            >
              {c.nombre}
            </Chip>
          ))}
          {!club && <Chip href={armarUrl(actual, { club: '1' })}>✦ Club</Chip>}
        </FilaChips>
        {club ? (
          <>
            <FilaChips>
              <span className="shrink-0 self-center text-[12px] font-bold text-carbon-500">Descuento Club</span>
              <Chip href={armarUrl(actual, { club_min: undefined })} activo={!clubMin}>Todos</Chip>
              {['5', '10', '15', '20'].map((x) => (
                <Chip key={x} href={armarUrl(actual, { club_min: clubMin === x ? undefined : x })} activo={clubMin === x}>
                  {x}% o más
                </Chip>
              ))}
              <Chip href={armarUrl(actual, { anticipado: anticipado ? undefined : '1' })} activo={anticipado}>
                Acceso anticipado
              </Chip>
              <Link href={armarUrl({ ...actual, club: undefined, club_min: undefined, anticipado: undefined })} scroll={false} className="shrink-0 self-center px-1 text-[13px] font-bold text-violeta underline underline-offset-2">
                Salir del Club
              </Link>
            </FilaChips>
            {tiendasClub.length > 0 && (
              <FilaChips>
                <span className="shrink-0 self-center text-[12px] font-bold text-carbon-500">Tienda</span>
                <Chip href={armarUrl(actual, { vendedor: undefined })} activo={!sp.vendedor}>Todas</Chip>
                {tiendasClub.map((t) => (
                  <Chip key={t.vendedor_id} href={armarUrl(actual, { vendedor: sp.vendedor === t.vendedor_id ? undefined : t.vendedor_id })} activo={sp.vendedor === t.vendedor_id}>
                    {t.alias}
                  </Chip>
                ))}
              </FilaChips>
            )}
            {ciudadesClub.length > 1 && (
              <FilaChips>
                <span className="shrink-0 self-center text-[12px] font-bold text-carbon-500">Ubicación</span>
                <Chip href={armarUrl(actual, { ciudad: undefined })} activo={!sp.ciudad}>Todo el país</Chip>
                {ciudadesClub.map((c) => (
                  <Chip key={c} href={armarUrl(actual, { ciudad: sp.ciudad === c ? undefined : c })} activo={sp.ciudad === c}>
                    {c}
                  </Chip>
                ))}
              </FilaChips>
            )}
          </>
        ) : null}
        {pideGenero(categoria) && (
          <FilaChips>
            <span className="shrink-0 self-center text-[12px] font-bold text-carbon-500">¿Para quién?</span>
            <Chip href={armarUrl(actual, { genero: undefined })} activo={!genero}>Todos</Chip>
            {GENEROS_CALZADO.filter((g) => g.valor !== 'unisex').map((g) => (
              <Chip key={g.valor} href={armarUrl(actual, { genero: genero === g.valor ? undefined : g.valor })} activo={genero === g.valor}>
                {g.nombre}
              </Chip>
            ))}
          </FilaChips>
        )}
        <FilaChips>
          <span className="shrink-0 self-center text-[12px] font-bold text-carbon-500">¿Qué buscás?</span>
          <Chip href={armarUrl(actual, { tipo: undefined })} activo={!tipo}>Todo</Chip>
          {tiposVisibles.map((t) => (
            <Chip key={t.valor} href={armarUrl(actual, { tipo: tipo === t.valor ? undefined : t.valor })} activo={tipo === t.valor}>
              {t.nombre}
            </Chip>
          ))}
        </FilaChips>
        <FilaChips>
          <PanelFiltros actual={actual} talles={tallesPara(categoria)} medida={MEDIDAS_ESPECIALES[categoria]?.titulo} marcas={marcas} activos={activosPanel} />
          {pastillas.map((p) => (
            <Link key={p.texto} href={armarUrl(actual, p.quitar)} scroll={false} className="chip shrink-0 gap-1 border-violeta/30 bg-lavanda/50 text-violeta">
              {p.texto}
              <X className="h-3.5 w-3.5" />
            </Link>
          ))}
          {pastillas.length > 1 && (
            <Link href={armarUrl({ q: sp.q, categoria: sp.categoria, genero, tipo, club: actual.club })} scroll={false} className="shrink-0 self-center px-1 text-[13px] font-bold text-violeta underline underline-offset-2">
              Borrar filtros
            </Link>
          )}
          {!pastillas.length && marcas.length > 0 && (
            <span className="shrink-0 self-center pr-1 text-[13px] font-extrabold text-violeta">Marcas en tendencia</span>
          )}
          {!pastillas.length &&
            marcas.slice(0, 8).map((m) => (
              <Chip key={m.marca} href={armarUrl(actual, { marca: m.marca })}>
                {m.marca}
              </Chip>
            ))}
        </FilaChips>
      </div>

      {bannerCat.items.length > 0 && (
        <div className="mt-5">
          <BannerAds items={bannerCat.items} alto="categoria" />
        </div>
      )}
      {destacados.length > 0 && (
        <section className="mt-5">
          <h2 className="mb-2 text-sm font-extrabold uppercase tracking-wide text-tinta">Destacados</h2>
          <div className="sin-scroll -mx-4 flex gap-3 overflow-x-auto px-4 md:mx-0 md:px-0">
            {destacados.map((p) => (
              <div key={p.id} className="w-36 shrink-0 md:w-44">
                <TarjetaPrenda prenda={p} />
              </div>
            ))}
          </div>
        </section>
      )}
      {conPerfil && (
        <div className="mt-4 flex items-center gap-2 rounded-2xl bg-lavanda px-4 py-2.5 text-[13px] text-violeta">
          <Sparkles className="h-4 w-4 shrink-0" />
          <span className="flex-1">{modoParaVos ? 'Te mostramos primero lo de tu talle y lo que te interesa.' : 'Estás viendo todas las prendas.'}</span>
          <Link href={modoParaVos ? '/buscar?todo=1' : '/buscar'} scroll={false} className="shrink-0 font-bold underline underline-offset-2">
            {modoParaVos ? 'Ver todo' : 'Ver lo mío'}
          </Link>
          <Link href="/cuenta/preferencias" className="shrink-0 font-bold">
            Cambiar
          </Link>
        </div>
      )}
      <p className="mb-3 mt-5 text-sm text-carbon-500">
        {modoParaVos
          ? `${organicas.length ? `${organicas.length} para vos` : 'Todavía no hay prendas de tu talle e intereses'} · ${organicas.length + resto.length} en total`
          : organicas.length === 1
            ? MEDIDAS_ESPECIALES[categoria] ? '1 producto' : '1 prenda'
            : `${organicas.length} ${MEDIDAS_ESPECIALES[categoria] ? 'productos' : 'prendas'}`}
      </p>
      {modoParaVos && !prendas.length && resto.length ? null : prendas.length ? (
        <GrillaPrendas prendas={prendas} />
      ) : (
        <Vacio icono={SearchX} titulo={MEDIDAS_ESPECIALES[categoria] ? 'No encontramos productos' : 'No encontramos prendas'} texto="Probá con otra búsqueda o sacá algún filtro." accion={{ href: '/buscar', label: 'Ver todo' }} />
      )}
      {modoParaVos && resto.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-3 text-lg font-extrabold text-tinta">Más prendas</h2>
          <GrillaPrendas prendas={resto} />
        </section>
      )}
    </div>
  );
}

function FilaChips({ children }: { children: React.ReactNode }) {
  return <div className="sin-scroll -mx-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:flex-wrap md:px-0">{children}</div>;
}

function Chip({ href, activo, children }: { href: string; activo?: boolean; children: React.ReactNode }) {
  return (
    <Link href={href} scroll={false} className={`chip shrink-0 ${activo ? 'chip-activo' : ''}`}>
      {children}
    </Link>
  );
}
