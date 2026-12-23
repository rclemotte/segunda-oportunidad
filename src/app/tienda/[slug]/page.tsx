import { notFound, redirect } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, ArrowUpDown, BadgeCheck, CalendarDays, Camera, CirclePlus, MapPin, Package, ShieldCheck, Shirt, ShoppingBag, Sparkles, Star, Store, Tag, Truck } from 'lucide-react';
import { SelloClub } from '@/components/SelloClub';
import { alcanceBeneficio, textoBeneficio } from '@/lib/club';
import { leerEscalones, tieneDescuento, type Escalones } from '@/lib/descuentos';
import { crearClienteServidor } from '@/lib/supabase/server';
import { OcultarConBarraCarrito } from '@/components/BarraCarrito';
import { consultarTiendasClub, consultarCatalogo } from '@/lib/consultas';
import type { Tienda } from '@/lib/tipos';
import { GrillaPrendas } from '@/components/TarjetaPrenda';
import { nombreCategoria, nombreTipo } from '@/lib/catalogo';
import { fecha } from '@/lib/format';
import { urlFoto } from '@/lib/storage';
import { Compartir } from './Compartir';
import { Vacio } from '@/components/ui/Vacio';
import { AvatarTienda } from '@/components/AvatarTienda';
import { TiendasHistorias } from '@/components/inicio/TiendasHistorias';
import { consultarHistorias } from '@/lib/consultasHistorias';
import { porCategoria } from '@/lib/historias';
import { consultarIndicadores, textoEstrellas } from '@/lib/indicadores';
import { BotonSeguir } from '@/components/tienda/BotonSeguir';
import { ContarVista } from '@/components/ContarVista';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// pasamanos.com.py/tienda/<slug>. Solo existe para tiendas con plan que incluye tienda propia (vista `tiendas`).
async function cargar(slug: string) {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) return null;
  const supabase = crearClienteServidor();
  const s = decodeURIComponent(slug).toLowerCase();
  // Links viejos con el id de la tienda
  const campo = UUID.test(s) ? 'id' : 'slug';
  if (campo === 'slug' && !/^[a-z0-9-]{3,40}$/.test(s)) return null;
  const { data } = await supabase.from('tiendas').select('*').eq(campo, s).maybeSingle();
  return data as Tienda | null;
}

export async function generateMetadata({ params }: { params: { slug: string } }) {
  const t = await cargar(params.slug);
  return t ? { title: t.alias, description: t.descripcion || `Tienda de ${t.alias} en Pasamanos` } : { title: 'Tienda' };
}

type Vista = 'inicio' | 'productos' | 'ofertas';

export default async function PaginaTienda({ params, searchParams }: { params: { slug: string }; searchParams: { ver?: string; tipo?: string; orden?: string } }) {
  const tienda = await cargar(params.slug);
  if (!tienda) notFound();
  if (tienda.slug && params.slug !== tienda.slug) redirect(`/tienda/${tienda.slug}`);
  const ver: Vista = searchParams.ver === 'productos' || searchParams.ver === 'ofertas' ? searchParams.ver : 'inicio';
  const orden = searchParams.orden === 'menor' || searchParams.orden === 'mayor' ? searchParams.orden : undefined;
  const todas = await consultarCatalogo({ vendedor: tienda.id, limite: 200, orden });
  const supabase = crearClienteServidor();
  const [{ data: desc }, { data: yo }, gruposHistorias, indicadores, { data: segs }] = await Promise.all([
    supabase.rpc('descuentos_cantidad', { p_vendedores: [tienda.id] }),
    supabase.auth.getUser(),
    consultarHistorias({ vendedor: tienda.id }),
    // Calificación y ventas reales (0073) y seguidores (0074); sin las migraciones no aparecen
    consultarIndicadores([tienda.id]),
    supabase.rpc('tienda_seguidores_cuenta', { p_vendedores: [tienda.id] }),
  ]);
  const ind = indicadores[tienda.id];
  const seguidores = ((segs ?? []) as { seguidores: number }[])[0]?.seguidores ?? null;
  const { data: sigo } = yo.user && yo.user.id !== tienda.id
    ? await supabase.from('tienda_seguidores').select('vendedor_id').eq('vendedor_id', tienda.id).eq('usuario_id', yo.user.id).maybeSingle()
    : { data: null };
  // Historias de las últimas 24 h (0072), un círculo por categoría: Novedades, Ofertas, Calzados…
  const historias = gruposHistorias[0] ? porCategoria(gruposHistorias[0]) : [];
  // El vendedor, en su propia tienda, ve el atajo para cambiar la portada y la foto
  const esMiTienda = yo.user?.id === tienda.id;
  const escalones = ((desc ?? []) as Escalones[]).map(leerEscalones)[0];
  const conDescuento = tieneDescuento(escalones);
  // Pasamanos Club (0043): beneficios que corren ahora en esta tienda
  const club = tienda.club ? (await consultarTiendasClub(tienda.id))[0] : undefined;

  const enOferta = todas.filter((p) => p.precio_original_gs && p.precio_original_gs > p.precio_gs);
  const destacadas = todas.filter((p) => p.destacada);
  // Tipos con productos, de más a menos
  const conteo = new Map<string, number>();
  todas.forEach((p) => p.tipo && conteo.set(p.tipo, (conteo.get(p.tipo) ?? 0) + 1));
  const tipos = [...conteo.entries()].sort((a, b) => b[1] - a[1]).map(([t]) => t);
  const base = ver === 'ofertas' ? enOferta : todas;
  const lista = searchParams.tipo ? base.filter((p) => p.tipo === searchParams.tipo) : base;
  const portada = todas.slice(0, 4).map((p) => p.fotos[0]).filter(Boolean);
  const url = (cambios: Record<string, string | undefined>) => {
    const q = new URLSearchParams();
    const v = { ver: ver === 'inicio' ? undefined : ver, tipo: searchParams.tipo, orden, ...cambios };
    Object.entries(v).forEach(([k, x]) => x && q.set(k, x));
    const t = q.toString();
    return `/tienda/${tienda.slug || tienda.id}${t ? `?${t}` : ''}`;
  };
  const insignias = [
    { i: Truck, t: 'Envíos a todo el país' },
    { i: ShieldCheck, t: 'Compra protegida' },
    ...(tienda.verificada ? [{ i: BadgeCheck, t: 'Vendedor verificado' }] : []),
    ...(tienda.fundadora ? [{ i: Star, t: 'Tienda Fundadora' }] : []),
  ];

  return (
    <div className="contenedor max-w-5xl pb-6 pt-3 md:pt-6">
      {!esMiTienda && <ContarVista vendedor={tienda.id} />}
      <Link href="/tiendas" className="mb-3 inline-flex items-center gap-1 text-sm font-bold text-violeta">
        <ArrowLeft className="h-4 w-4" /> Tiendas
      </Link>

      {/* Portada: fotos de sus productos + logo */}
      <section className="tarjeta overflow-hidden p-0">
        <div className="relative h-32 overflow-hidden bg-violeta md:h-44">
          {tienda.foto_portada ? (
            <img src={urlFoto(tienda.foto_portada)} alt="" className="absolute inset-0 h-full w-full object-cover" />
          ) : portada.length > 0 && (
            <div className="absolute inset-0 grid grid-cols-4 grid-rows-1">
              {portada.map((f, i) => (
                <img key={i} src={urlFoto(f)} alt="" className={`col-span-2 h-full min-h-0 w-full object-cover md:col-span-1 ${i >= 2 ? 'hidden md:block' : ''}`} />
              ))}
            </div>
          )}
          {/* La portada propia se ve tal cual; la armada con productos lleva el velo violeta */}
          {!tienda.foto_portada && <div className="absolute inset-0 bg-gradient-to-t from-violeta/80 via-violeta/30 to-violeta/10" />}
          {/* Celular: compartir arriba a la derecha de la portada, para dejarle lugar al nombre */}
          {!esMiTienda && (
            <span className="absolute right-3 top-3 rounded-full bg-white/95 md:hidden">
              <Compartir titulo={tienda.alias} vendedorId={tienda.id} />
            </span>
          )}
          {esMiTienda && (
            <Link href="/vender/tienda#fotos" className="absolute right-3 top-3 inline-flex items-center gap-1.5 rounded-xl bg-white/95 px-3 py-1.5 text-[12px] font-bold text-violeta shadow-sm">
              <Camera className="h-3.5 w-3.5" /> Editar portada y foto
            </Link>
          )}
        </div>
        <div className="relative px-4 pb-5 md:px-6">
          {tienda.foto_perfil ? (
            <AvatarTienda
              alias={tienda.alias}
              foto={tienda.foto_perfil}
              className="absolute -top-10 left-4 h-20 w-20 rounded-full border-4 border-white bg-lila shadow-tarjeta md:left-6 md:h-24 md:w-24"
            />
          ) : (
            // Sin logo: un ícono de tienda (no la inicial, que en tiendas como "25 Store" parecía un número)
            <span className="absolute -top-10 left-4 grid h-20 w-20 place-items-center rounded-full border-4 border-white bg-violeta text-white shadow-tarjeta md:left-6 md:h-24 md:w-24">
              <Store className="h-9 w-9" />
            </span>
          )}
          {/* Referencia de Ángel: nombre y ubicación a la izquierda, Seguir a la derecha; abajo la fila de números con íconos */}
          <div className="flex items-start gap-2 pl-24 pt-2 md:pl-28">
            <div className="min-w-0 flex-1">
              <h1 className="flex items-center gap-1.5 text-xl font-extrabold text-tinta md:text-2xl">
                <span className="line-clamp-2 break-words">{tienda.alias}</span>
                {tienda.verificada && <BadgeCheck className="h-5 w-5 shrink-0 fill-ok text-white" aria-label="Vendedor verificado" />}
                {tienda.club && <SelloClub />}
              </h1>
              <p className="flex items-center gap-1 text-[13px] text-carbon-500">
                <MapPin className="h-3.5 w-3.5 shrink-0" /> <span className="truncate">{tienda.ciudad}</span>
              </p>
              {seguidores !== null && seguidores > 0 && (
                <p className="text-[12px] text-carbon-500">
                  {seguidores} {seguidores === 1 ? 'seguidor' : 'seguidores'}
                </p>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {esMiTienda || seguidores === null ? (
                <Link href={url({ ver: 'productos', tipo: undefined })} className="btn-primario h-10 px-4 text-[14px]">
                  <ShoppingBag className="h-4 w-4" /> Productos
                </Link>
              ) : (
                <BotonSeguir
                  vendedorId={tienda.id}
                  siguiendo={!!sigo}
                  usuarioId={yo.user?.id ?? null}
                  volver={`/tienda/${tienda.slug || tienda.id}`}
                  className="!h-10 !w-auto px-4 text-[14px]"
                />
              )}
              <span className={esMiTienda ? '' : 'hidden md:block'}>
                <Compartir titulo={tienda.alias} vendedorId={tienda.id} />
              </span>
            </div>
          </div>
          <div className="mt-4 grid grid-cols-4 divide-x divide-carbon/10 rounded-2xl border border-violeta-100 py-2.5 text-center text-[11.5px] leading-tight text-carbon-500">
            <p className="flex flex-col items-center gap-0.5 px-1">
              <span className="inline-flex items-center gap-1 text-[16px] font-extrabold text-tinta">
                <Star className="h-4 w-4 fill-violeta text-violeta" />
                {ind && ind.estrellas != null && ind.resenas > 0 ? textoEstrellas(ind.estrellas) : 'Nueva'}
              </span>
              {ind && ind.ventas > 0 ? `(${ind.ventas} ${ind.ventas === 1 ? 'venta' : 'ventas'})` : 'sin ventas aún'}
            </p>
            <p className="flex flex-col items-center gap-0.5 px-1">
              <Package className="h-5 w-5 text-violeta" />
              <span><b className="text-tinta">{tienda.prendas_activas}</b> productos</span>
            </p>
            <p className="flex flex-col items-center gap-0.5 px-1">
              <span className="grid h-5 min-w-5 place-items-center rounded-full border-[1.5px] border-violeta px-1 text-[11px] font-extrabold text-violeta">{enOferta.length}</span>
              en oferta
            </p>
            <p className="flex flex-col items-center gap-0.5 px-1">
              <CalendarDays className="h-5 w-5 text-violeta" />
              <span>Desde {fecha(tienda.creado_en).replace(/^\d+ /, '')}</span>
            </p>
          </div>
          {tienda.descripcion && <p className="mt-3 whitespace-pre-line text-sm text-carbon">{tienda.descripcion}</p>}
          {(historias.length > 0 || esMiTienda) && (
            <div className="mt-4">
              <TiendasHistorias grupos={historias} />
              {esMiTienda && (
                <Link href="/vender/historias" className="mt-2 inline-flex items-center gap-1.5 text-[13px] font-bold text-violeta">
                  <CirclePlus className="h-4 w-4" /> {historias.length ? 'Subir otra historia' : 'Subí tu primera historia: se ve 24 horas en el inicio'}
                </Link>
              )}
            </div>
          )}
          <div className="sin-scroll -mx-4 mt-3 flex gap-2 overflow-x-auto px-4 md:mx-0 md:flex-wrap md:px-0">
            {insignias.map(({ i: I, t }) => (
              <span key={t} className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-lavanda/60 px-3 py-2 text-[12px] font-semibold text-violeta">
                <I className="h-4 w-4" /> {t}
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* Beneficios Club de la tienda */}
      {club && club.beneficios.length > 0 && (
        <Link href="/club" className="mt-4 flex items-start gap-3 rounded-3xl bg-degrade-violeta p-4 text-white">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-lila text-violeta">
            <Sparkles className="h-6 w-6" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-extrabold text-lila">Para socios de Pasamanos Club</span>
            {club.beneficios.slice(0, 3).map((b) => (
              <span key={b.id} className="block text-sm">
                <b>{textoBeneficio(b)}</b>
                {b.tipo !== 'pct' && b.tipo !== 'monto' ? ` · ${alcanceBeneficio(b, nombreCategoria)}` : b.prendas ? ` en ${b.prendas} productos` : b.categorias?.length ? ` en ${b.categorias.map(nombreCategoria).join(', ')}` : ''}
                {b.descripcion ? <span className="text-white/70"> · {b.descripcion}</span> : null}
              </span>
            ))}
            <span className="mt-1 block text-[12px] text-white/70">Unite gratis al Club: los beneficios se aplican solos al comprar.</span>
          </span>
        </Link>
      )}

      {/* Promo de la tienda: LLEVÁ MÁS Y PAGÁ MENOS, con los % reales de su Pasamanos Multiplica */}
      {conDescuento && (
        <section className="mt-4 overflow-hidden rounded-3xl bg-degrade-violeta p-4 text-white">
          <div className="flex items-center gap-3">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-lima text-tinta">
              <Tag className="h-6 w-6" />
            </span>
            <div className="min-w-0">
              <p className="text-[17px] font-extrabold uppercase leading-tight tracking-wide">Llevá más y pagá menos</p>
              <p className="text-[12px] text-white/75">En esta tienda, con un solo envío. Se aplica solo en el carrito.</p>
            </div>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2 text-center">
            {[
              ['2ª prenda', escalones!.pct_2],
              ['3ª prenda', escalones!.pct_3],
              ['4ª y más', escalones!.pct_4 ?? 0],
            ]
              .filter(([, pct]) => Number(pct) > 0)
              .map(([t, pct]) => (
                <div key={t as string} className="rounded-2xl bg-white/10 px-2 py-2">
                  <p className="text-[20px] font-extrabold leading-none text-lima">−{pct}%</p>
                  <p className="mt-1 text-[11px] font-semibold text-white/85">{t}</p>
                </div>
              ))}
          </div>
        </section>
      )}

      {/* Pestañas */}
      <nav className="sticky top-16 z-20 -mx-4 mt-4 flex border-b border-carbon/10 bg-fondo/95 px-4 backdrop-blur md:static md:mx-0 md:px-0">
        {([
          ['inicio', 'Inicio'],
          ['productos', 'Productos'],
          ['ofertas', `Ofertas${enOferta.length ? ` (${enOferta.length})` : ''}`],
        ] as [Vista, string][]).map(([v, t]) => (
          <Link
            key={v}
            href={url({ ver: v === 'inicio' ? undefined : v, tipo: undefined })}
            scroll={false}
            className={`flex-1 border-b-[3px] py-3 text-center text-sm font-bold md:flex-none md:px-6 ${ver === v ? 'border-violeta text-violeta' : 'border-transparent text-carbon-500'}`}
          >
            {t}
          </Link>
        ))}
      </nav>

      {ver === 'inicio' ? (
        <div className="mt-5 space-y-8">
          {destacadas.length > 0 && (
            <section>
              <h2 className="mb-3 flex items-center gap-1.5 text-lg font-extrabold text-tinta">
                <Star className="h-5 w-5" /> Destacados
              </h2>
              <GrillaPrendas prendas={destacadas} conPorcentaje />
            </section>
          )}
          {enOferta.length > 0 && (
            <section>
              <div className="mb-3 flex items-end justify-between">
                <h2 className="text-lg font-extrabold text-tinta">Ofertas</h2>
                <Link href={url({ ver: 'ofertas' })} className="text-sm font-bold text-violeta">Ver todas →</Link>
              </div>
              <GrillaPrendas prendas={enOferta.slice(0, 10)} dosFilas conPorcentaje />
            </section>
          )}
          <section>
            <div className="mb-3 flex items-end justify-between">
              <h2 className="text-lg font-extrabold text-tinta">Lo último</h2>
              <Link href={url({ ver: 'productos' })} className="text-sm font-bold text-violeta">Ver todo →</Link>
            </div>
            {todas.length ? (
              <GrillaPrendas prendas={todas.slice(0, 10)} dosFilas conPorcentaje />
            ) : (
              <Vacio icono={Shirt} titulo="Esta tienda no tiene productos publicados ahora" texto="Volvé pronto: suben cosas nuevas seguido." />
            )}
          </section>
        </div>
      ) : (
        <div className="mt-4">
          <div className="flex items-center gap-2">
            <div className="sin-scroll -ml-4 flex flex-1 gap-2 overflow-x-auto pl-4 md:ml-0 md:flex-wrap md:pl-0">
              <Link href={url({ tipo: undefined })} scroll={false} className={`chip shrink-0 ${!searchParams.tipo ? 'chip-activo' : ''}`}>Todo</Link>
              {tipos.map((t) => (
                <Link key={t} href={url({ tipo: t })} scroll={false} className={`chip shrink-0 ${searchParams.tipo === t ? 'chip-activo' : ''}`}>
                  {nombreTipo(t)}
                </Link>
              ))}
            </div>
            <Link
              href={url({ orden: orden === 'menor' ? 'mayor' : orden === 'mayor' ? undefined : 'menor' })}
              scroll={false}
              className="chip shrink-0 gap-1 bg-white"
            >
              <ArrowUpDown className="h-3.5 w-3.5" /> {orden === 'menor' ? 'Menor precio' : orden === 'mayor' ? 'Mayor precio' : 'Recientes'}
            </Link>
          </div>
          <div className="mt-4">
            {lista.length ? (
              <GrillaPrendas prendas={lista} conPorcentaje />
            ) : (
              <Vacio icono={Shirt} titulo={ver === 'ofertas' ? 'Esta tienda no tiene ofertas ahora' : 'No hay productos de este tipo'} />
            )}
          </div>
        </div>
      )}

      {/* Armá tu paquete */}
      {todas.length > 1 && (
        <OcultarConBarraCarrito>
          <div className="sticky bottom-24 z-30 mt-6 md:bottom-4">
            <div className="flex items-center gap-3 rounded-3xl border border-violeta/10 bg-white p-3 shadow-[0_8px_30px_rgba(51,7,106,0.18)] md:p-4">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-lavanda text-violeta">
                <Package className="h-5 w-5" />
              </span>
              <div className="min-w-0 flex-1 text-[13px] leading-tight">
                <p className="font-extrabold text-violeta">Armá tu paquete{conDescuento ? ' y ahorrá' : ''}</p>
                <p className="truncate text-carbon-500">
                  {conDescuento ? `2ª prenda −${escalones!.pct_2}% · ` : ''}un solo envío
                </p>
              </div>
              <Link href="/carrito" className="btn-primario h-10 shrink-0 px-4 text-sm">
                <ShoppingBag className="h-4 w-4" /> Carrito
              </Link>
            </div>
          </div>
        </OcultarConBarraCarrito>
      )}
    </div>
  );
}
