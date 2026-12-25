import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AlertCircle, ArrowRight, CheckCircle2, ChevronLeft, ClipboardList, Lock, MapPin, Receipt, Shirt, ShieldCheck, Sparkles, Coins, Truck } from 'lucide-react';
import { hastaCorto, pts, textoBeneficio } from '@/lib/club';
import { crearClienteServidor } from '@/lib/supabase/server';
import { gs, haceCuanto } from '@/lib/format';
import { MEDIDAS_ESPECIALES, NOMBRE_TIENDA_OCULTO, SIN_DETALLES, nombreCategoria, nombreDetalle, nombreEstadoPrenda, nombreGenero, nombreOrigen, nombreTipo, pideGenero, tieneMedida } from '@/lib/catalogo';
import type { Prenda } from '@/lib/tipos';
import { Galeria } from './Galeria';
import { BotonComprar } from './BotonComprar';
import { PanelOferta } from './PanelOferta';
import { BotonPreguntar } from './BotonPreguntar';
import type { Oferta } from '@/lib/ofertas';
import { BotonFavorito } from '@/components/BotonFavorito';
import { urlFoto } from '@/lib/storage';
import { consultarSugerencias } from '@/lib/consultas';
import { prendasPatrocinadas } from '@/lib/anuncios';
import { Patrocinado } from '@/components/ads/Patrocinado';
import { CuentaRegresiva } from '@/components/CuentaRegresiva';
import { NOMBRE_CAMPANA, precioConCampana } from '@/lib/campanas';
import { leerEscalones, leerTramos, textoTramos, tieneDescuento, type Escalones } from '@/lib/descuentos';
import { ModuloMultiplica } from './ModuloMultiplica';
import { BeneficiosBancarios } from './BeneficiosBancarios';
import type { Beneficio } from '@/lib/financieras';
import { GrillaPrendas, TarjetaPrenda } from '@/components/TarjetaPrenda';
import { consultarIndicadores } from '@/lib/indicadores';
import { TarjetaVendedor } from './TarjetaVendedor';
import { CompartirPrenda } from './CompartirPrenda';
import { ContarVista } from '@/components/ContarVista';
import { MarcarEmbudo, MarcarFicha } from '@/components/MarcarEmbudo';

export const dynamic = 'force-dynamic';

async function cargar(id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const supabase = crearClienteServidor();
  const { data } = await supabase.from('catalogo').select('*').eq('id', id).maybeSingle();
  return data as Prenda | null;
}

export async function generateMetadata({ params }: { params: { id: string } }) {
  const p = await cargar(params.id);
  return { title: p ? `${p.titulo} · ${gs(p.precio_gs)}` : 'Prenda' };
}

export default async function PaginaPrenda({ params, searchParams }: { params: { id: string }; searchParams: { ad?: string } }) {
  const prenda = await cargar(params.id);
  if (!prenda) notFound();

  const supabase = crearClienteServidor();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const esMia = user?.id === prenda.vendedor_id;
  // El admin ve un atajo para editar la publicación de cualquier vendedor
  const esAdmin = !!user && !esMia && (await supabase.from('perfiles').select('rol').eq('id', user.id).maybeSingle()).data?.rol === 'admin';
  // Pasamanos Ads (0065): productos parecidos de otras tiendas, patrocinados
  const [sugerencias, patro, indicadores, { data: tiendaVend }] = await Promise.all([
    consultarSugerencias(prenda),
    esMia
      ? Promise.resolve({ cada: 6, prendas: [] })
      : prendasPatrocinadas('ficha', { categoria: prenda.categoria, excluir: [prenda.id], excluir_vendedor: prenda.vendedor_id, limite: 5 }),
    // Calificación, ventas y tiempo de respuesta reales (0073) y la foto de la tienda (0068)
    consultarIndicadores([prenda.vendedor_id]),
    prenda.vendedor_alias
      ? supabase.from('tiendas').select('foto_perfil').eq('id', prenda.vendedor_id).maybeSingle()
      : Promise.resolve({ data: null as { foto_perfil: string | null } | null }),
  ]);
  // Acceso anticipado Club (0044): mientras dure, solo la compran los socios
  const anticipada = prenda.estado === 'activa' && !!prenda.club_anticipado_hasta && new Date(prenda.club_anticipado_hasta).getTime() > Date.now();
  const socio = anticipada && !!user && (await supabase.from('perfiles').select('club_socio').eq('id', user.id).maybeSingle()).data?.club_socio === true;
  // Cashback en puntos de la tienda para socios (0046; si la migración no corrió, no aparece)
  const { data: cbs } = prenda.tienda_club && prenda.estado === 'activa'
    ? await supabase.rpc('club_cashback_tiendas', { p_vendedores: [prenda.vendedor_id] })
    : { data: null };
  const cashback = ((cbs ?? []) as { valor: number; minimo_gs: number; tope_gs: number | null }[])[0];
  const ptsPrenda = cashback ? Math.min(Math.floor((prenda.precio_gs * Number(cashback.valor)) / 100), cashback.tope_gs ?? Infinity) : 0;
  // Pasamanos Multiplica de la tienda (0033; si la migración no corrió, los escalones de 0031)
  let { data: desc, error: errDesc } = await supabase.rpc('multiplica_tiendas', { p_vendedores: [prenda.vendedor_id] });
  if (errDesc) ({ data: desc } = await supabase.rpc('descuentos_cantidad', { p_vendedores: [prenda.vendedor_id] }));
  const escalonesTienda = ((desc ?? []) as Escalones[]).map(leerEscalones)[0];
  // La prenda participa si está en Multiplica y (la tienda acumula o la prenda no tiene descuento propio)
  const conDescuentoPropio = (prenda.descuento_pct ?? 0) > 0;
  const participa = prenda.multiplica !== false && (escalonesTienda?.acumula !== false || !conDescuentoPropio);
  const escalones = participa ? escalonesTienda : undefined;
  // Lo que suma Pasamanos (0034): solo si la tienda califica y hay presupuesto
  const { data: pmData } = participa ? await supabase.rpc('pm_oferta_tiendas', { p_vendedores: [prenda.vendedor_id] }) : { data: null };
  const pmFila = ((pmData ?? []) as { pm_2: number; pm_3: number; pm_4: number; pm_minimo_gs: number }[])[0];
  const aportePm = pmFila ? { pct_2: Number(pmFila.pm_2) || 0, pct_3: Number(pmFila.pm_3) || 0, pct_4: Number(pmFila.pm_4) || 0, minimo_gs: Number(pmFila.pm_minimo_gs) || 0 } : undefined;
  // Descuento por monto de la tienda (0035): si no acumula, la prenda con descuento propio no cuenta
  const { data: montoData } = await supabase.rpc('monto_tiendas', { p_vendedores: [prenda.vendedor_id] });
  const tramosTienda = ((montoData ?? []) as Record<string, unknown>[]).map(leerTramos)[0];
  const tramos = tramosTienda?.tramos.length && (tramosTienda.acumula || !conDescuentoPropio) ? tramosTienda : undefined;
  // Beneficios de bancos y cooperativas publicados (0053; si la migración no corrió, no aparece nada)
  const { data: bancData } = prenda.estado === 'activa' ? await supabase.rpc('beneficios_prenda', { p_prenda: prenda.id }) : { data: null };
  const beneficiosBanco = (bancData ?? []) as Beneficio[];
  // Ofertas de precio: apagadas desde Admin → Promociones (0033). Las aceptadas se respetan.
  const { data: ofertasOn, error: errOfertas } = await supabase.rpc('ofertas_habilitadas');
  const ofertasActivas = errOfertas ? true : ofertasOn !== false;
  const urlVendedor = prenda.vendedor_alias ? `/tienda/${prenda.vendedor_slug || prenda.vendedor_id}` : `/buscar?vendedor=${prenda.vendedor_id}`;

  // Ofertas: las del comprador por esta prenda, o cuántas pendientes tiene el vendedor
  let ofertas: Oferta[] = [];
  let pendientesVendedor = 0;
  if (user && !esMia) {
    const { data } = await supabase
      .from('ofertas')
      .select('*')
      .eq('prenda_id', prenda.id)
      .eq('comprador_id', user.id)
      .order('creado_en', { ascending: false });
    ofertas = (data ?? []) as Oferta[];
  } else if (esMia) {
    const { count } = await supabase
      .from('ofertas')
      .select('id', { count: 'exact', head: true })
      .eq('prenda_id', prenda.id)
      .eq('estado', 'pendiente')
      .gt('vence_en', new Date().toISOString());
    pendientesVendedor = count ?? 0;
  }
  // Campaña de la tienda que corre ahora (0036): flash o liquidación
  const camp = precioConCampana(prenda);
  // Precio a tachar y % que ahorra: el de la campaña o el precio original que cargó el vendedor
  const tachado = camp.pct > 0 && camp.antes ? camp.antes : prenda.precio_original_gs && prenda.precio_original_gs > camp.precio ? prenda.precio_original_gs : null;
  const ahorroPct = tachado ? Math.round((1 - camp.precio / tachado) * 100) : 0;
  const itemCarrito = {
    id: prenda.id,
    titulo: prenda.titulo,
    precio_gs: camp.precio,
    talle: prenda.talle,
    foto: prenda.fotos[0] ?? '',
    vendedor_id: prenda.vendedor_id,
    vendedor_alias: prenda.vendedor_alias ?? NOMBRE_TIENDA_OCULTO,
  };

  // Se llega desde un anuncio (0067): se aclara que fue patrocinado y se puede ver/denunciar el anuncio
  const piezaAd = searchParams.ad && /^[0-9a-f-]{36}$/i.test(searchParams.ad) ? searchParams.ad : null;

  return (
    <div className="contenedor pb-32 pt-4 md:pb-0 md:pt-8">
      {!esMia && <ContarVista prenda={prenda.id} />}
      {!esMia && <MarcarEmbudo paso="ficha" />}
      {!esMia && <MarcarFicha prendaId={params.id} />}
      {piezaAd && (
        <div className="mb-3 flex items-center justify-between gap-2 rounded-2xl bg-lila/50 px-3 py-2 text-[13px]">
          <span className="flex items-center gap-2"><Patrocinado /> Llegaste desde un anuncio</span>
          <Link href={`/anuncios/${piezaAd}`} prefetch={false} className="font-bold text-violeta underline">Sobre este anuncio</Link>
        </div>
      )}
      {/* Celular: volver a la izquierda; compartir y favorito a la derecha (referencia de Ángel) */}
      <div className="mb-3 flex items-center justify-between md:hidden">
        <Link href="/buscar" aria-label="Volver" className="grid h-10 w-10 place-items-center rounded-full bg-white text-tinta shadow-tarjeta">
          <ChevronLeft className="h-5 w-5" />
        </Link>
        <span className="flex items-center gap-2">
          <CompartirPrenda titulo={prenda.titulo} precio={gs(camp.precio)} prendaId={prenda.id} vendedorId={prenda.vendedor_id} />
          <BotonFavorito id={prenda.id} className="h-10 w-10" />
        </span>
      </div>
      <div className="grid gap-6 md:grid-cols-2 md:gap-10">
        <div className="relative">
          <Galeria
            fotos={prenda.fotos}
            titulo={prenda.titulo}
            acciones={
              <>
                <BotonFavorito id={prenda.id} className="h-10 w-10" />
                <CompartirPrenda titulo={prenda.titulo} precio={gs(camp.precio)} prendaId={prenda.id} vendedorId={prenda.vendedor_id} />
              </>
            }
          />
        </div>

        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <span className="flex flex-wrap gap-1.5">
              <span className="rounded-lg bg-lila px-2.5 py-1 text-[13px] font-bold text-violeta-700">{nombreOrigen(prenda.origen)}</span>
              <span className="inline-flex items-center gap-1 rounded-lg bg-lima-50 px-2.5 py-1 text-[13px] font-bold text-tinta">
                <Sparkles className="h-3.5 w-3.5 text-[#5E8A00]" /> {nombreEstadoPrenda(prenda.estado_prenda, prenda.categoria)}
              </span>
            </span>
            <span className="hidden text-[12px] text-carbon-500 md:inline">{haceCuanto(prenda.publicada_en ?? prenda.creado_en)}</span>
          </div>
          <div>
            <h1 className="text-2xl font-extrabold leading-tight text-carbon md:text-3xl">{prenda.titulo}</h1>
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="text-[32px] font-extrabold leading-none text-violeta">{gs(camp.precio)}</span>
              {tachado && <span className="text-[16px] text-carbon-300 line-through">{gs(tachado)}</span>}
              {ahorroPct > 0 && (
                <span className="rounded-full bg-violeta px-3 py-1 text-[15px] font-extrabold text-white">
                  {camp.tipo ? `${NOMBRE_CAMPANA[camp.tipo]} ` : ''}−{ahorroPct}%
                </span>
              )}
            </div>
            {prenda.descripcion && <p className="mt-3 whitespace-pre-line text-[15px] leading-relaxed text-carbon-500">{prenda.descripcion}</p>}
          </div>

          {camp.tipo === 'flash' && camp.hasta && prenda.estado === 'activa' && <CuentaRegresiva hasta={camp.hasta} />}

          {anticipada && (
            <div className="flex items-center gap-3 rounded-2xl bg-lila px-4 py-3 text-violeta">
              <Sparkles className="h-5 w-5 shrink-0" />
              <span className="text-[13px]">
                <b>Acceso anticipado Club hasta el {hastaCorto(prenda.club_anticipado_hasta!)}</b>
                <span className="block">{socio || esMia ? 'La estás viendo antes que nadie: solo los socios la pueden comprar ahora.' : 'Hasta entonces solo la pueden comprar los socios de Pasamanos Club.'}</span>
              </span>
            </div>
          )}

          {/* Pasamanos Club (0043): beneficio exclusivo de la tienda para socios */}
          {prenda.estado === 'activa' && prenda.tienda_club && prenda.club_tipo && Number(prenda.club_valor) > 0 && (
            <Link href="/club" className="flex items-center gap-3 rounded-2xl bg-degrade-violeta px-4 py-3 text-white">
              <Sparkles className="h-5 w-5 shrink-0 text-lila" />
              <span className="text-[13px]">
                <b className="text-lila">Socios de Pasamanos Club: {textoBeneficio({ tipo: prenda.club_tipo, valor: Number(prenda.club_valor), minimo_gs: prenda.club_minimo_gs })}</b>
                <span className="block text-white/75">Lo paga la tienda y se aplica solo en el carrito. Unite gratis.</span>
              </span>
            </Link>
          )}

          {cashback && ptsPrenda > 0 && (
            <Link href="/cuenta/club" className="flex items-center gap-3 rounded-2xl bg-lavanda px-4 py-3 text-violeta">
              <Coins className="h-5 w-5 shrink-0" />
              <span className="text-[13px]">
                <b>Socios: ganás hasta {pts(ptsPrenda)} con esta prenda</b>
                <span className="block text-carbon-500">
                  {Number(cashback.valor).toLocaleString('es-PY')}% en puntos{Number(cashback.minimo_gs) > 0 ? ` en compras desde ${gs(Number(cashback.minimo_gs))}` : ''}, para usar en esta tienda. 1 punto = Gs. 1.
                </span>
              </span>
            </Link>
          )}

          {tieneMedida(prenda.categoria, prenda.talle) && (
            <div>
              <p className="mb-2 text-[15px] font-extrabold text-tinta">{MEDIDAS_ESPECIALES[prenda.categoria]?.titulo ?? 'Talle'}</p>
              <div className="flex flex-wrap items-center gap-2">
                <span className="grid h-11 min-w-[52px] place-items-center rounded-full bg-violeta px-4 text-[16px] font-extrabold text-white">{prenda.talle}</span>
                {prenda.estado === 'activa' && (prenda.stock ?? 1) > 1 && <span className="text-[13px] text-carbon-500">{prenda.stock} disponibles</span>}
              </div>
            </div>
          )}
          {prenda.estado === 'activa' && (prenda.stock ?? 1) <= 1 && (
            <p className="flex items-center gap-2.5 rounded-2xl bg-ok-bg px-4 py-3 text-[15px] font-bold text-ok">
              <CheckCircle2 className="h-5 w-5 shrink-0" /> ¡Última unidad disponible!
            </p>
          )}


          <dl className="tarjeta divide-y divide-carbon/5 px-4 pb-1 text-[15px]">
            <div className="flex items-center gap-2 pb-2 pt-4 text-[17px] font-extrabold text-tinta">
              <ClipboardList className="h-5 w-5 text-violeta" /> Detalles del producto
            </div>
            <Fila k="Categoría" v={nombreCategoria(prenda.categoria)} />
            {pideGenero(prenda.categoria) && prenda.genero && <Fila k="Para" v={nombreGenero(prenda.genero)} />}
            {prenda.tipo && (
              <Fila
                k="Tipo"
                v={
                  <Link href={`/buscar?categoria=${prenda.categoria}&tipo=${prenda.tipo}`} className="underline decoration-violeta/30 underline-offset-2">
                    {nombreTipo(prenda.tipo)}
                  </Link>
                }
              />
            )}
            {prenda.marca && (
              <Fila
                k="Marca"
                v={
                  <Link href={`/buscar?marca=${encodeURIComponent(prenda.marca)}`} className="underline decoration-violeta/30 underline-offset-2">
                    {prenda.marca}
                  </Link>
                }
              />
            )}
            {prenda.color && <Fila k="Color" v={prenda.color} />}
            <Fila k="Estado" v={nombreEstadoPrenda(prenda.estado_prenda, prenda.categoria)} />
            {prenda.vendedor_ciudad && (
              <Fila
                k="Ubicación"
                v={
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-4 w-4" /> {prenda.vendedor_ciudad}
                  </span>
                }
              />
            )}
          </dl>
          <TarjetaVendedor
            alias={prenda.vendedor_alias}
            foto={tiendaVend?.foto_perfil}
            ciudad={prenda.vendedor_ciudad}
            verificado={prenda.vendedor_verificado}
            club={prenda.tienda_club}
            url={urlVendedor}
            ind={indicadores[prenda.vendedor_id]}
          />
          {/* Chat antes de comprar (0086): consulta privada con el vendedor */}
          {!esMia && ['activa', 'reservada'].includes(prenda.estado) && <BotonPreguntar prendaId={prenda.id} logueado={!!user} />}


          <Detalles detalles={prenda.detalles ?? []} nota={prenda.detalles_nota ?? ''} />

          <div className="space-y-2.5">
            <div className="flex items-center gap-4 rounded-2xl bg-lavanda px-4 py-3.5">
              <ShieldCheck className="h-7 w-7 shrink-0 text-violeta" />
              <span>
                <span className="block text-[15px] font-extrabold text-violeta">Compra protegida</span>
                <span className="block text-[13px] text-carbon-500">Tu pago queda guardado hasta que recibís la prenda.</span>
              </span>
            </div>
            <div className="flex items-center gap-4 rounded-2xl bg-lavanda px-4 py-3.5">
              <Truck className="h-7 w-7 shrink-0 text-violeta" />
              <span>
                <span className="block text-[15px] font-extrabold text-violeta">Envíos a todo el país</span>
                <span className="block text-[13px] text-carbon-500">Recibí tu compra en la dirección que prefieras.</span>
              </span>
            </div>
          </div>

          {!esMia && prenda.estado === 'activa' && tieneDescuento(escalones) && (
            <ModuloMultiplica escalones={escalones!} aporte={aportePm} urlVendedor={urlVendedor} />
          )}
          {!esMia && prenda.estado === 'activa' && tramos && (
            <div className="flex items-start gap-2 rounded-2xl bg-lavanda/60 px-4 py-3 text-[13px] text-violeta">
              <Receipt className="mt-0.5 h-4 w-4 shrink-0" />
              <p>
                <b>Descuento por monto en esta tienda:</b> {textoTramos(tramos, gs)}. Se calcula sobre el total de tus prendas de esta tienda, sin el envío.
              </p>
            </div>
          )}
          {!esMia && <BeneficiosBancarios beneficios={beneficiosBanco} />}

          {/* Ofertas apagadas: solo se muestra si ya tiene una oferta aceptada (se respeta) */}
          {!esMia && prenda.estado === 'activa' && (ofertasActivas || ofertas[0]?.estado === 'aceptada') && (
            <div id="oferta" className="scroll-mt-24">
              <PanelOferta prenda={itemCarrito} ultima={ofertas[0] ?? null} hechas={ofertas.length} logueado={!!user} />
            </div>
          )}
          {esMia && ofertasActivas && pendientesVendedor > 0 && (
            <Link href="/vender/ofertas" className="flex items-center justify-between rounded-2xl bg-lila px-4 py-3 text-sm font-bold text-violeta">
              {pendientesVendedor === 1 ? 'Tenés 1 oferta por esta prenda' : `Tenés ${pendientesVendedor} ofertas por esta prenda`}
              <span>Responder →</span>
            </Link>
          )}

          {esAdmin && !['reservada', 'vendida'].includes(prenda.estado) && (
            <Link href={`/admin/prendas/${prenda.id}`} className="btn-secundario w-full">
              Editar publicación (admin)
            </Link>
          )}

          {anticipada && !socio && !esMia ? (
            <div className="space-y-2">
              <Link href={user ? '/cuenta/club' : `/ingresar?next=${encodeURIComponent(`/prenda/${prenda.id}`)}`} className="btn-primario w-full">
                <Lock className="h-4 w-4" /> Unite gratis al Club para comprarla ahora
              </Link>
              <p className="text-center text-[12px] text-carbon-500">Desde el {hastaCorto(prenda.club_anticipado_hasta!)} la puede comprar cualquiera.</p>
            </div>
          ) : (
          <div id="comprar" className="scroll-mt-24">
          <BotonComprar
            prenda={itemCarrito}
            disponible={prenda.estado === 'activa'}
            esMia={esMia}
            estado={prenda.estado}
            escalones={aportePm && escalones ? { ...escalones, pct_2: escalones.pct_2 + aportePm.pct_2, pct_3: escalones.pct_3 + aportePm.pct_3, pct_4: (escalones.pct_4 ?? 0) + aportePm.pct_4 } : escalones}
            tienda={prenda.vendedor_alias ? `/tienda/${prenda.vendedor_slug || prenda.vendedor_id}` : null}
          />
          </div>
          )}
        </div>
      </div>

      {sugerencias.length > 0 && (
        <section className={patro.prendas.length ? 'mt-10' : 'mb-16 mt-10 md:mb-0'}>
          <div className="mb-3 flex items-baseline justify-between gap-3">
            <h2 className="flex items-center gap-2 text-[19px] font-extrabold text-tinta">
              <Shirt className="h-5 w-5 text-violeta" /> Más de este vendedor
            </h2>
            <Link href={urlVendedor} className="inline-flex shrink-0 items-center gap-1 text-[14px] font-bold text-violeta">
              Ver todo <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
          {tieneDescuento(escalones) && <p className="-mt-2 mb-3 text-[13px] font-semibold text-violeta">Sumalas a tu compra y ahorrá más</p>}
          {/* Carrusel de 3 por pantalla: primero su talle, después la misma categoría y precio parecido */}
          <div className="-mx-4 flex snap-x gap-2.5 overflow-x-auto px-4 pb-2 md:mx-0 md:px-0">
            {sugerencias.map((s) => (
              <div key={s.id} className="w-[31%] shrink-0 snap-start sm:w-[30%] md:w-[19%]">
                {/* Celular: solo foto y precio, tres por pantalla como en la referencia; escritorio: tarjeta completa */}
                <div className="relative md:hidden">
                  <Link href={`/prenda/${s.id}`} className="block">
                    <span className="block aspect-[4/5] overflow-hidden rounded-2xl bg-lavanda">
                      {s.fotos[0] && <img src={urlFoto(s.fotos[0])} alt={s.titulo} loading="lazy" className="h-full w-full object-cover" />}
                    </span>
                    <span className="mt-1.5 block truncate text-[13px] font-extrabold text-violeta">{gs(precioConCampana(s).precio)}</span>
                  </Link>
                  <BotonFavorito id={s.id} className="absolute right-1.5 top-1.5 h-8 w-8" />
                </div>
                <div className="hidden md:block">
                  <TarjetaPrenda prenda={s} />
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {patro.prendas.length > 0 && (
        <section className="mb-16 mt-10 md:mb-0">
          <div className="mb-3 flex items-center gap-2">
            <h2 className="text-lg font-extrabold text-carbon">También te puede gustar</h2>
            <Patrocinado />
          </div>
          <GrillaPrendas prendas={patro.prendas} />
        </section>
      )}
    </div>
  );
}

function Detalles({ detalles, nota }: { detalles: string[]; nota: string }) {
  // Prendas publicadas antes de que existiera el campo: no mostramos nada
  if (!detalles.length) return null;
  if (detalles.includes(SIN_DETALLES)) {
    return (
      <div className="flex items-center gap-2 rounded-2xl bg-ok-bg px-4 py-3 text-ok">
        <CheckCircle2 className="h-5 w-5 shrink-0" />
        <p className="text-[13px] font-semibold">El vendedor declaró que no tiene detalles.</p>
      </div>
    );
  }
  return (
    <div className="rounded-2xl bg-alerta-bg px-4 py-3 text-alerta">
      <p className="flex items-center gap-2 text-[13px] font-bold">
        <AlertCircle className="h-5 w-5 shrink-0" /> Detalles a tener en cuenta
      </p>
      <ul className="mt-2 flex flex-wrap gap-1.5">
        {detalles.map((d) => (
          <li key={d} className="rounded-full bg-white/70 px-2.5 py-1 text-[12px] font-semibold">{nombreDetalle(d)}</li>
        ))}
      </ul>
      {nota && <p className="mt-2 text-[13px] text-carbon">{nota}</p>}
    </div>
  );
}

function Fila({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between py-3">
      <dt className="text-carbon-500">{k}</dt>
      <dd className="font-semibold">{v}</dd>
    </div>
  );
}
