import Link from 'next/link';
import { BadgeCheck, Boxes, Camera, CircleDashed, Package, Calculator, Users, ChevronRight, Clock, Grid2x2, Landmark, Layers, Megaphone, Plus, Rocket, Settings, ShieldAlert, Sparkles, Store, Tag, TrendingUp, Wallet } from 'lucide-react';
import { requerirSesion } from '@/lib/sesion';
import { requerirContrato } from '@/lib/contrato';
import { fecha, gs } from '@/lib/format';
import { CODIGOS_PLAN, ESTADOS_EN_CURSO, ESTADOS_PEDIDO, nombreEnvio, type CodigoPlan } from '@/lib/catalogo';
import { cargarPlanes, planDelVendedor } from '@/lib/planes';
import { urlFoto } from '@/lib/storage';
import { Aviso } from '@/components/ui/Aviso';
import { AvatarTienda } from '@/components/AvatarTienda';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { Kpi } from '@/components/ui/Kpi';
import { Titulo } from '@/components/ui/Titulo';
import { FormVendedor } from './FormVendedor';
import { SubirDePlan } from './SubirDePlan';
import { estadoSuspension, NOMBRE_SANCION, type Falta } from '@/lib/faltas';
import { TarjetaFundadora } from './TarjetaFundadora';
import { PedirUbicacion } from './PedirUbicacion';
import { Indicadores, type PedidoIndicador, type PrendaIndicador } from './Indicadores';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Vender' };

type Venta = {
  id: string;
  estado: string;
  subtotal_gs: number;
  comision_gs: number;
  /** Descuento que puso el vendedor y el que aportó Pasamanos (0031/0034) */
  descuento_gs?: number;
  aporte_pasamanos_gs?: number;
  /** Parte del envío que regala la tienda a socios del Club (0044) */
  envio_tienda_gs?: number;
  /** Puntos Club que regaló la tienda al socio (0046) */
  cashback_pts?: number;
  /** Puntos de la campaña de invitaciones de la tienda (0047) */
  referido_pts?: number;
  metodo_envio: string;
  ciudad_destino: string;
  guia: string | null;
  horario_vendedor: string | null;
  creado_en: string;
  pedido_items: { id: string; titulo: string; talle: string; foto: string | null }[];
};

export default async function Vender({ searchParams }: { searchParams: { guardado?: string; ubicacion?: string; plan?: string; periodo?: string } }) {
  // Plan elegido al registrarse: viene en el link o quedó guardado en la cuenta
  const pedido = searchParams.plan ?? null;
  const { supabase, user, perfil } = await requerirSesion(pedido ? `/vender?plan=${encodeURIComponent(pedido)}` : '/vender');
  await requerirContrato(supabase, pedido ? `/vender?plan=${encodeURIComponent(pedido)}` : '/vender');
  const { data: vendedor } = await supabase.from('vendedores').select('*').eq('perfil_id', user.id).maybeSingle();

  if (!vendedor) {
    const codigo = [pedido, user.user_metadata?.plan_elegido].find((c): c is CodigoPlan => (CODIGOS_PLAN as readonly string[]).includes(c ?? ''));
    const elegido = codigo ? (await cargarPlanes(supabase))[codigo] : null;
    return (
      <div className="contenedor max-w-2xl pt-4 md:pt-8">
        <Titulo titulo="Quiero vender" subtitulo="Tres pasos y ya podés publicar" volver="/cuenta" />
        {elegido && (
          <div className="mb-4">
            <Aviso tipo="info">
              Elegiste el plan <b>{elegido.nombre}</b> ({elegido.comision_pct}% de comisión
              {elegido.precio_gs > 0 ? `, ${gs(elegido.precio_gs)}` : ', gratis'}). Completá tus datos de vendedor
              {elegido.precio_gs > 0 ? ' y en el paso siguiente activás el plan.' : ' y ya podés publicar.'}{' '}
              <Link href="/vender/suscripcion" className="font-bold underline">Ver planes</Link>
            </Aviso>
          </div>
        )}
        <FormVendedor usuarioId={user.id} inicial={{ departamento: perfil?.departamento || undefined, ciudad: perfil?.ciudad || undefined, fechaNacimiento: perfil?.fecha_nacimiento || undefined }} planElegido={elegido && elegido.precio_gs > 0 ? elegido.codigo : null} />
      </div>
    );
  }

  // Dirección de retiro (0038). select('*'): si la columna todavía no existe, no se muestra el aviso.
  const { data: privadoRetiro } = (await supabase.from('vendedores_privado').select('*').eq('perfil_id', user.id).maybeSingle()) as {
    data: { direccion_retiro?: string | null; horarios_retiro?: string | null; ubicacion_retiro?: string | null; lat_retiro?: number | null } | null;
  };
  const privadoRetiroCol = privadoRetiro && 'direccion_retiro' in privadoRetiro ? privadoRetiro : null;
  // Sin el pin no aparecen Moto Bolt, Uber ni Entrega en mano (0042 exige lat/lng de retiro): se le pide con ventana + aviso fijo
  const faltaPin = !!privadoRetiroCol && 'lat_retiro' in privadoRetiroCol && privadoRetiroCol.lat_retiro == null;
  const [{ data: saldo }, { data: ventas }, { count: publicadas }, { data: cuenta }, { count: vencidas }, infoPlan] = await Promise.all([
    supabase.from('saldos_vendedor').select('*').eq('vendedor_id', user.id).maybeSingle(),
    supabase
      .from('pedidos')
      .select('*, pedido_items(id, titulo, talle, foto)')
      .eq('vendedor_id', user.id)
      .neq('estado', 'pago_en_revision')
      .order('creado_en', { ascending: false })
      .limit(30),
    // La vista catalogo ya marca 'vencida' según el plan (con plan pago no vencen)
    supabase.from('catalogo').select('id', { count: 'exact', head: true }).eq('vendedor_id', user.id).eq('estado', 'activa'),
    supabase.from('cuentas_cobro').select('verificada').eq('vendedor_id', user.id).maybeSingle(),
    supabase.from('catalogo').select('id', { count: 'exact', head: true }).eq('vendedor_id', user.id).eq('estado', 'vencida'),
    planDelVendedor(supabase, vendedor),
  ]);

  const { data: ajustePrueba } = await supabase.from('ajustes').select('valor').eq('clave', 'dias_prueba').maybeSingle();
  const { count: ofertasPendientes } = await supabase
    .from('ofertas')
    .select('id', { count: 'exact', head: true })
    .eq('vendedor_id', user.id)
    .eq('estado', 'pendiente')
    .gt('vence_en', new Date().toISOString());

  // Indicadores (Tus números): prendas publicadas y ventas de los últimos 180 días
  const hace180 = new Date(Date.now() - 180 * 86400000).toISOString();
  const [{ data: prendasInd }, { data: pedidosInd }] = await Promise.all([
    supabase.from('catalogo').select('precio_gs, stock, estado, vence_en').eq('vendedor_id', user.id).in('estado', ['activa', 'vencida']).limit(5000),
    supabase
      .from('pedidos')
      .select('estado, subtotal_gs, comision_gs, creado_en, pedido_items(id)')
      .eq('vendedor_id', user.id)
      .gte('creado_en', hace180)
      .limit(5000),
  ]);
  const pedidosIndicador: PedidoIndicador[] = (pedidosInd ?? []).map((x) => ({
    estado: x.estado,
    subtotal_gs: x.subtotal_gs,
    comision_gs: x.comision_gs,
    creado_en: x.creado_en,
    items: (x.pedido_items as unknown[] | null)?.length ?? 0,
  }));

  // Faltas (0030): si la migración no corrió, no hay datos y no se muestra nada
  const { data: faltasData } = await supabase.from('faltas').select('*').eq('vendedor_id', user.id).is('anulada_en', null).order('creado_en', { ascending: false });
  const faltas = (faltasData ?? []) as Falta[];
  const susp = estadoSuspension(vendedor);

  const lista = (ventas ?? []) as Venta[];
  const vendidoTotal = lista.filter((v) => v.estado !== 'cancelado').reduce((s, v) => s + v.subtotal_gs, 0);
  const porDespachar = lista.filter((v) => v.estado === 'coordinar_vendedor' || v.estado === 'preparar_envio');
  const { codigo: plan, plan: datosPlan, comision, planes } = infoPlan;
  const diasRestantes = plan !== 'ninguno' ? Math.ceil((new Date(vendedor.plan_vence_en).getTime() - Date.now()) / 86400000) : null;

  return (
    <div className="contenedor max-w-4xl pt-4 md:pt-8">
      {faltaPin && <PedirUbicacion />}
      <section className="rounded-[28px] bg-degrade-violeta p-5 text-white md:p-7">
        <div className="flex items-start justify-between">
          <div className="flex min-w-0 items-center gap-3">
            {datosPlan.muestra_tienda && (
              <Link href="/vender/tienda#fotos" className="relative shrink-0" aria-label="Cambiar foto de perfil y portada">
                <AvatarTienda alias={vendedor.alias} foto={vendedor.foto_perfil} className="h-12 w-12 rounded-full border-2 border-white/80 bg-lila text-lg text-violeta" />
                <span className="absolute -bottom-1 -right-1 grid h-6 w-6 place-items-center rounded-full border-2 border-white bg-violeta text-white">
                  <Camera className="h-3 w-3" />
                </span>
              </Link>
            )}
          <div className="min-w-0">
            <p className="text-sm text-white/70">Tu tienda</p>
            <h1 className="flex items-center gap-1.5 text-2xl font-extrabold">
              {datosPlan.muestra_tienda ? <Link href={`/tienda/${vendedor.slug}`}>{vendedor.alias}</Link> : vendedor.alias}
              {vendedor.estado_kyc === 'aprobado' && <BadgeCheck className="h-5 w-5 text-lila" />}
            </h1>
          </div>
          </div>
          <Link href="/vender/datos" className="flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-white/10 px-3 text-sm font-bold" aria-label="Mis datos">
            <Settings className="h-4 w-4" /> Mis datos
          </Link>
        </div>
        <p className="mt-4 text-sm text-white/70">Saldo a cobrar</p>
        <p className="text-3xl font-extrabold text-lila">{gs(saldo?.disponible_gs ?? 0)}</p>
        <p className="text-[12px] text-white/60">
          Se transfiere a tu cuenta en la próxima liquidación ·{' '}
          <Link href="/vender/cobros" className="font-bold text-white underline">
            Ver mis cobros
          </Link>
        </p>
        <div className="mt-4 grid grid-cols-3 gap-2">
          <Kpi oscuro titulo="Retenido" valor={gs(saldo?.retenido_gs ?? 0)} nota="hasta la entrega" />
          <Kpi oscuro titulo="Vendido" valor={gs(vendidoTotal)} />
          <Kpi oscuro titulo="Publicadas" valor={String(publicadas ?? 0)} />
        </div>
      </section>

      <div className="mt-4 space-y-3">
        {searchParams.guardado && <Aviso tipo="ok">Guardamos tus datos.</Aviso>}
        {searchParams.ubicacion && !faltaPin && <Aviso tipo="ok">¡Gracias! Guardamos tu ubicación de retiro: tus compradores cercanos ya pueden elegir Moto Bolt, Uber o Entrega en mano.</Aviso>}
        {susp.suspendido ? (
          <Aviso tipo="error">
            <b>{susp.definitiva ? 'Tu cuenta de vendedor está suspendida de forma definitiva.' : `Tu cuenta de vendedor está suspendida hasta el ${fecha(susp.hasta)}.`}</b>{' '}
            Tus prendas no se muestran y no podés publicar, porque {faltas.length === 1 ? 'tenés 1 falta' : `tenés ${faltas.length} faltas`} por publicar prendas que ya no tenías.
            Lo que ya vendiste se entrega y tu saldo se paga igual.
          </Aviso>
        ) : faltas.length > 0 ? (
          <Aviso tipo="alerta">
            <b>{NOMBRE_SANCION[faltas[0].sancion]}: tenés {faltas.length === 1 ? '1 falta' : `${faltas.length} faltas`}.</b>{' '}
            {faltas[0].nota ? `${faltas[0].nota}. ` : ''}Publicá solo lo que tenés disponible y pausá lo que vendas por otro lado.
            Con 2 faltas la cuenta se suspende 7 días y con 3, de forma definitiva.
          </Aviso>
        ) : null}
        {!!ofertasPendientes && (
          <Link href="/vender/ofertas" className="block">
            <Aviso tipo="alerta">
              <b>{ofertasPendientes === 1 ? 'Tenés 1 oferta de precio' : `Tenés ${ofertasPendientes} ofertas de precio`} esperando respuesta.</b>{' '}
              <span className="underline">Aceptar o rechazar</span>
            </Aviso>
          </Link>
        )}
        {faltaPin ? (
          <Link href="/vender/ubicacion" className="block">
            <Aviso tipo="alerta" titulo="Marcá en el mapa dónde retiramos tus ventas">
              Sin ese punto, los compradores cerca de vos no ven Moto Bolt, Uber Envíos ni Entrega en mano. <span className="font-bold underline">Marcar mi ubicación (1 minuto)</span>
            </Aviso>
          </Link>
        ) : (
          privadoRetiroCol &&
          (!privadoRetiroCol.direccion_retiro || ('horarios_retiro' in privadoRetiroCol && !privadoRetiroCol.horarios_retiro)) && (
            <Aviso tipo="alerta">
              <Link href="/vender/ubicacion" className="underline">Completá la dirección y los horarios de retiro</Link> para que el envío pase a buscar tus ventas.
            </Aviso>
          )
        )}
        {!vendedor.departamento && (
          <Aviso tipo="alerta">
            <Link href="/vender/datos" className="underline">Completá tu departamento</Link> para que los compradores de tu zona puedan elegir Moto Bolt o Uber Envíos.
          </Aviso>
        )}
        {!!vencidas && (
          <Aviso tipo="alerta">
            {vencidas === 1 ? 'Tenés 1 publicación vencida que ya no se ve.' : `Tenés ${vencidas} publicaciones vencidas que ya no se ven.`}{' '}
            <Link href="/vender/prendas" className="underline">Republicalas</Link> para que vuelvan al catálogo.
          </Aviso>
        )}
        {vendedor.estado_kyc === 'pendiente' && (
          <Aviso tipo="alerta">Estamos revisando tu cédula y tu cuenta. Ya podés publicar; vas a poder cobrar cuando te aprobemos.</Aviso>
        )}
        {vendedor.estado_kyc === 'rechazado' && (
          <Aviso tipo="error">
            No pudimos verificar tus datos{vendedor.motivo_rechazo ? `: ${vendedor.motivo_rechazo}` : ''}. <Link href="/vender/datos" className="underline">Actualizalos acá</Link>.
          </Aviso>
        )}
        {cuenta && !cuenta.verificada && vendedor.estado_kyc === 'aprobado' && (
          <Aviso tipo="alerta">Estamos verificando tu nueva cuenta de cobro.</Aviso>
        )}
      </div>

      {vendedor.fundadora_desde && vendedor.fundadora_hasta && (
        <TarjetaFundadora
          desde={vendedor.fundadora_desde}
          hasta={vendedor.fundadora_hasta}
          vendidoEnElPeriodo={pedidosIndicador
            .filter((x) => x.estado !== 'cancelado' && x.creado_en >= vendedor.fundadora_desde && x.creado_en <= vendedor.fundadora_hasta)
            .reduce((s, x) => s + x.subtotal_gs, 0)}
          comisionGratis={planes.ninguno.comision_pct}
          comisionPro={planes.pro.comision_pct}
          nombrePro={planes.pro.nombre}
          ahora={Date.now()}
        />
      )}

      <Indicadores
        prendas={(prendasInd ?? []) as PrendaIndicador[]}
        pedidos={pedidosIndicador}
        comisionPct={comision}
        periodo={searchParams.periodo ?? '30'}
        ahora={Date.now()}
      />

      {plan === 'ninguno' && (
        <SubirDePlan
          actual={datosPlan}
          habitual={planes.emprende}
          profesional={planes.pro}
          publicadas={publicadas ?? 0}
          vencidas={vencidas ?? 0}
          puedeProbar={!vendedor.prueba_usada_en}
          diasPrueba={Number(ajustePrueba?.valor) || 15}
        />
      )}

      {datosPlan.muestra_tienda && !vendedor.foto_perfil && !vendedor.foto_portada && (
        <Link href="/vender/tienda#fotos" className="tarjeta mt-4 flex items-center gap-3 border-2 border-dashed border-violeta-400 p-4">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-lila text-violeta">
            <Camera className="h-5 w-5" />
          </span>
          <span className="min-w-0 flex-1 text-sm">
            <span className="block font-bold text-violeta">Poné tu logo y la portada de tu tienda</span>
            <span className="block text-carbon-500">Tu foto de perfil y tu portada salen en tu página, en las tarjetas de tiendas y en la portada de Pasamanos.</span>
          </span>
          <ChevronRight className="h-5 w-5 text-violeta" />
        </Link>
      )}

      {datosPlan.descuento_cantidad && !Number(vendedor.descuento_2_pct) && !Number(vendedor.descuento_3_pct) && !Number(vendedor.descuento_4_pct) && (
        <Link href="/vender/tienda" className="tarjeta mt-4 flex items-center gap-3 border-2 border-dashed border-violeta-400 p-4">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-lila text-violeta">
            <Tag className="h-5 w-5" />
          </span>
          <span className="min-w-0 flex-1 text-sm">
            <span className="block font-bold text-violeta">Vendé más prendas por compra</span>
            <span className="block text-carbon-500">
              Elegí cuánto descontás en la 2ª, 3ª y 4ª prenda (sugerido 5%, 10% y 15%). Sale en tus prendas y en el carrito, y el comprador paga un solo envío.
            </span>
          </span>
          <ChevronRight className="h-5 w-5 text-violeta" />
        </Link>
      )}

      <div className="mt-4 grid grid-cols-2 gap-3">
        <Link href="/vender/publicar" className="btn-acento h-14">
          <Plus className="h-5 w-5" /> Publicar prenda
        </Link>
        <Link href="/vender/prendas" className="btn-secundario h-14">
          <Grid2x2 className="h-5 w-5" /> Mis prendas
        </Link>
      </div>

      <Link href="/vender/suscripcion" className="tarjeta mt-3 flex items-center gap-3 p-4 transition hover:bg-lavanda/40">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-lila text-violeta">
          <Sparkles className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1 text-sm">
          {plan === 'ninguno' ? (
            <>
              <p className="font-bold text-violeta">Plan Ocasional · {comision}% de comisión</p>
              <p className="text-carbon-500">
                {vendedor.prueba_usada_en
                  ? `Tus productos salen como “Vendedor de Pasamanos”. Con ${planes.emprende.nombre} tenés tienda propia y pagás ${planes.emprende.comision_pct}%.`
                  : `Probá gratis el plan ${planes.pro.nombre}: tienda propia, inventario, punto de venta, caja y clientes, y ${planes.pro.comision_pct}% de comisión.`}
              </p>
            </>
          ) : (
            <>
              <p className="font-bold text-violeta">Plan {datosPlan.nombre} · {comision}% de comisión</p>
              <p className={diasRestantes !== null && diasRestantes <= 3 ? 'font-bold text-alerta' : 'text-carbon-500'}>
                {diasRestantes !== null && diasRestantes <= 3
                  ? `Vence en ${diasRestantes} ${diasRestantes === 1 ? 'día' : 'días'} (${fecha(vendedor.plan_vence_en)}) · confirmá tu suscripción`
                  : `Vence el ${fecha(vendedor.plan_vence_en)} · renovar o cambiar de plan`}
              </p>
            </>
          )}
        </div>
        <ChevronRight className="h-5 w-5 text-violeta" />
      </Link>

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <Atajo href="/vender/multiplica" icono={<Layers className="h-5 w-5" />} titulo="Pasamanos Multiplica" texto={datosPlan.descuento_cantidad ? 'Descuentos por llevar varias prendas: vendé más por compra' : 'No incluido en tu plan'} />
        <Atajo
          href="/vender/club"
          icono={<Sparkles className="h-5 w-5" />}
          titulo="Mis beneficios Club"
          texto={vendedor.club_estado === 'aprobada' ? 'Tu tienda es Tienda Club: armá descuentos para los socios' : plan === 'pro' ? 'Pedí la entrada a Pasamanos Club y ganá visibilidad' : `Pasamanos Club, con el plan ${planes.pro.nombre}`}
        />
        <Atajo href="/vender/campanas-bancarias" icono={<Landmark className="h-5 w-5" />} titulo="Campañas bancarias" texto={plan === 'pro' ? 'Sumate a promociones de bancos y cooperativas' : `Con el plan ${planes.pro.nombre}`} />
        <Atajo href="/anunciar" icono={<Megaphone className="h-5 w-5" />} titulo="Pasamanos Ads" texto={plan === 'pro' || plan === 'emprende' ? 'Patrocinados con el descuento de tu plan' : 'Que tus productos se vean primero, desde Gs. 5.000 por día'} />
        <Atajo href="/vender/emprende" icono={<Rocket className="h-5 w-5" />} titulo="Pasamanos Emprende" texto="Financiá tu mercadería con bancos y cooperativas, y hacé tus números" />
        <Atajo href="/vender/caja" icono={<Calculator className="h-5 w-5" />} titulo="Punto de venta y caja" texto={datosPlan.punto_venta ? 'Ventas del local, Instagram o WhatsApp sin comisión' : `Incluido en el plan ${planes.pro.nombre}`} />
        <Atajo href="/vender/clientes" icono={<Users className="h-5 w-5" />} titulo="Clientes" texto={datosPlan.punto_venta ? 'Fichas, notas e historial de compras' : `Incluido en el plan ${planes.pro.nombre}`} />
        <Atajo href="/vender/inventario" icono={<Boxes className="h-5 w-5" />} titulo="Inventario" texto={datosPlan.inventario ? 'Stock, SKU, costo y margen' : `Desde el plan ${planes.emprende.nombre}`} />
        <Atajo href="/vender/tienda" icono={<Store className="h-5 w-5" />} titulo="Mi tienda online" texto={datosPlan.muestra_tienda ? `Foto de perfil, portada y link: pasamanos.com.py/tienda/${vendedor.slug}` : `Tu página propia, desde el plan ${planes.emprende.nombre}`} />
        <Atajo href="/vender/estadisticas" icono={<TrendingUp className="h-5 w-5" />} titulo="Estadísticas" texto="Vistas, seguidores, ventas, ingresos y lo más visto de tu tienda" />
        <Atajo href="/vender/historias" icono={<CircleDashed className="h-5 w-5" />} titulo="Mis historias" texto={datosPlan.muestra_tienda ? 'Fotos de 24 h en el inicio, con tus productos para comprar al toque' : `Desde el plan ${planes.emprende.nombre}`} />
        <Atajo href="/mayoristas" icono={<Package className="h-5 w-5" />} titulo="Mayoristas: vendé sin stock" texto={datosPlan.revende ? 'Revendé productos de Pasamanos: nosotros entregamos y cobramos' : `Revendé sin stock con el plan ${planes.pro.nombre}`} />
        {datosPlan.tendencias && (
          <Atajo href="/vender/tendencias" icono={<TrendingUp className="h-5 w-5" />} titulo="Tendencias del mercado" texto="Qué se vende y a qué precio publican las otras tiendas" />
        )}
      </div>

      {porDespachar.length > 0 && (
        <div className="mt-6">
          <Aviso tipo="info">
            <b>Tenés {porDespachar.length} {porDespachar.length === 1 ? 'venta' : 'ventas'} para despachar.</b> Logística te va a escribir por WhatsApp para saber en qué horario pasar a retirar.
          </Aviso>
        </div>
      )}

      <h2 id="ventas" className="mb-3 mt-6 text-lg font-extrabold text-tinta">Tus ventas</h2>
      {lista.length ? (
        <ul className="space-y-3">
          {lista.map((v) => {
            const e = ESTADOS_PEDIDO[v.estado];
            return (
              <li key={v.id} className="tarjeta p-4">
                <div className="flex items-start gap-3">
                  <img src={urlFoto(v.pedido_items[0]?.foto)} alt="" className="h-16 w-14 shrink-0 rounded-xl object-cover" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-bold">{v.pedido_items.map((i) => i.titulo).join(', ')}</p>
                    <p className="text-[12px] text-carbon-500">
                      {fecha(v.creado_en)} · {nombreEnvio(v.metodo_envio)}
                      {v.ciudad_destino && ` a ${v.ciudad_destino}`}
                    </p>
                  </div>
                  <Etiqueta tono={e?.tono}>{e?.nombre}</Etiqueta>
                </div>
                {/* Liquidación (spec §10): cuánto vendió, la comisión, cuánto recibe y quién puso cada descuento */}
                <dl className="mt-3 space-y-1 rounded-2xl bg-fondo p-3 text-[13px]">
                  {(v.descuento_gs ?? 0) > 0 && (
                    <>
                      <div className="flex justify-between text-carbon-500"><dt>Precio publicado</dt><dd>{gs(v.subtotal_gs + v.descuento_gs!)}</dd></div>
                      <div className="flex justify-between text-carbon-500"><dt>Tu descuento</dt><dd>−{gs(v.descuento_gs!)}</dd></div>
                    </>
                  )}
                  <div className="flex justify-between text-carbon-500"><dt>Vendiste</dt><dd>{gs(v.subtotal_gs)}</dd></div>
                  <div className="flex justify-between text-carbon-500"><dt>Comisión Pasamanos</dt><dd>−{gs(v.comision_gs)}</dd></div>
                  {(v.envio_tienda_gs ?? 0) > 0 && (
                    <div className="flex justify-between text-carbon-500"><dt>Envío Club que regalaste</dt><dd>−{gs(v.envio_tienda_gs!)}</dd></div>
                  )}
                  {(v.referido_pts ?? 0) > 0 && (
                    <div className="flex justify-between text-carbon-500"><dt>Puntos de tu campaña de invitaciones</dt><dd>−{gs(v.referido_pts!)}</dd></div>
                  )}
                  {(v.cashback_pts ?? 0) > 0 && (
                    <div className="flex justify-between text-carbon-500"><dt>Puntos Club que regalaste</dt><dd>−{gs(v.cashback_pts!)}</dd></div>
                  )}
                  <div className="flex justify-between border-t border-carbon/5 pt-1 font-extrabold text-violeta"><dt>Para vos</dt><dd>{gs(v.subtotal_gs - v.comision_gs - (v.envio_tienda_gs ?? 0) - (v.cashback_pts ?? 0) - (v.referido_pts ?? 0))}</dd></div>
                  {(v.aporte_pasamanos_gs ?? 0) > 0 && (
                    <p className="pt-1 text-[12px] font-semibold text-ok">
                      Además Pasamanos le hizo al comprador un descuento de {gs(v.aporte_pasamanos_gs!)} que paga Pasamanos: no se te descuenta.
                    </p>
                  )}
                </dl>
                {v.horario_vendedor && ESTADOS_EN_CURSO.includes(v.estado) && (
                  <p className="mt-2 text-[12px] text-carbon-500">Retiro acordado: <b>{v.horario_vendedor}</b>. Tené el paquete listo.</p>
                )}
                {v.guia && <p className="mt-2 text-[12px] text-carbon-500">Guía: {v.guia}</p>}
                {(ESTADOS_EN_CURSO.includes(v.estado) || v.estado === 'preparar_envio') && (
                  <Link href={`/vender/ventas/${v.id}`} className="btn-secundario mt-3 h-10 w-full text-sm">
                    <Package className="h-4 w-4" /> Informar entrega o cargar código
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="tarjeta flex items-center gap-3 p-5 text-sm text-carbon-500">
          <Clock className="h-5 w-5 text-violeta" /> Todavía no vendiste. Las prendas con buenas fotos se venden más rápido.
        </div>
      )}

      <div className="mt-6 flex items-start gap-3 rounded-2xl bg-lavanda p-4 text-[13px] text-violeta">
        <Wallet className="mt-0.5 h-5 w-5 shrink-0" />
        <p>Lo que vendés queda <b>retenido</b> hasta que el comprador recibe la prenda. Después pasa a <b>saldo a cobrar</b> y te lo transferimos.</p>
      </div>
      {vendedor.estado_kyc !== 'aprobado' && (
        <p className="mt-3 flex items-center gap-1.5 text-[12px] text-carbon-500"><ShieldAlert className="h-4 w-4" /> Cobrás cuando verifiquemos tu identidad.</p>
      )}
    </div>
  );
}

function Atajo({ href, icono, titulo, texto }: { href: string; icono: React.ReactNode; titulo: string; texto: string }) {
  return (
    <Link href={href} className="tarjeta flex items-center gap-3 p-4 transition hover:bg-lavanda/40">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-lavanda text-violeta">{icono}</span>
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-bold text-violeta">{titulo}</p>
        <p className="truncate text-carbon-500">{texto}</p>
      </div>
      <ChevronRight className="h-5 w-5 text-violeta" />
    </Link>
  );
}
