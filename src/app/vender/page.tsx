import Link from 'next/link';
import { BadgeCheck, Camera, Check, ChevronRight, ShieldAlert, Wallet } from 'lucide-react';
import { requerirSesion } from '@/lib/sesion';
import { requerirContrato } from '@/lib/contrato';
import { fecha, gs } from '@/lib/format';
import { CODIGOS_PLAN, ESTADOS_PEDIDO, diaMesPromo, nombreEnvio, type CodigoPlan } from '@/lib/catalogo';
import { cargarPlanes, planDelVendedor } from '@/lib/planes';
import { urlFoto } from '@/lib/storage';
import { cargarInsignias, enumerar, ESTADOS_POR_COORDINAR, faltantesTienda, traerTodas, type VentaPanel } from '@/lib/panelVendedor';
import type { ResumenClientes } from '@/lib/clientes';
import { ultimoDia } from '@/lib/gastos';
import { cargarPorPagar, cargarResumen, type Finanzas } from '@/lib/negocio';
import { hoyPy } from '@/lib/ventaLocal';
import { Aviso } from '@/components/ui/Aviso';
import { AvatarTienda } from '@/components/AvatarTienda';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { Titulo } from '@/components/ui/Titulo';
import { ActualizarSolo } from '@/components/vendedor/ActualizarSolo';
import { AvisosPanel, type AvisoPanel } from '@/components/vendedor/AvisosPanel';
import { AlertasNegocio, ResumenNegocioPanel } from '@/components/vendedor/ResumenNegocio';
import { Herramientas } from '@/components/vendedor/Herramientas';
import { Promociones, type Promo } from '@/components/vendedor/Promociones';
import { FormVendedor } from './FormVendedor';
import { SubirDePlan } from './SubirDePlan';
import { estadoSuspension, NOMBRE_SANCION, type Falta } from '@/lib/faltas';
import { TarjetaFundadora } from './TarjetaFundadora';
import { PedirUbicacion } from './PedirUbicacion';
import { Indicadores, PERIODOS_PANEL, type PrendaIndicador } from './Indicadores';
import { EstadisticasVentas } from './EstadisticasVentas';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Vender' };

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
              {elegido.gratis_vigente ? `, gratis hasta el ${diaMesPromo(elegido.gratis_hasta)}` : elegido.precio_gs > 0 ? `, ${gs(elegido.precio_gs)}` : ', gratis'}). Completá tus datos de vendedor
              {elegido.precio_gs > 0 ? ' y en el paso siguiente activás el plan.' : ' y ya podés publicar.'}{' '}
              <Link href="/vender/suscripcion" className="font-bold underline">Ver planes</Link>
            </Aviso>
          </div>
        )}
        <FormVendedor usuarioId={user.id} inicial={{ nombreCompleto: perfil?.nombre || undefined, ciNumero: perfil?.ci_numero || undefined, whatsapp: perfil?.telefono || undefined, departamento: perfil?.departamento || undefined, ciudad: perfil?.ciudad || undefined, fechaNacimiento: perfil?.fecha_nacimiento || undefined }} planElegido={elegido && elegido.precio_gs > 0 ? elegido.codigo : null} />
      </div>
    );
  }

  const ahora = Date.now();
  const dias = PERIODOS_PANEL.find((p) => p.valor === searchParams.periodo)?.dias ?? 30;
  // Si a la base le falta alguna migración, esa consulta viene vacía y el panel sigue andando sin ese dato
  const [{ data: retiro }, { data: saldo }, ventas, prendas, { data: cuenta }, infoPlan, { data: ajustePrueba }, { count: ofertas }, { data: faltasData }, { data: visitasData }] =
    await Promise.all([
      supabase.from('vendedores_privado').select('*').eq('perfil_id', user.id).maybeSingle(),
      supabase.from('saldos_vendedor').select('*').eq('vendedor_id', user.id).maybeSingle(),
      traerTodas<VentaPanel>((desde, hasta) =>
        supabase
          .from('pedidos')
          .select('id, estado, subtotal_gs, comision_gs, creado_en, metodo_envio, ciudad_destino, pedido_items(prenda_id, titulo, foto, precio_gs)')
          .eq('vendedor_id', user.id)
          .neq('estado', 'pago_en_revision')
          .order('creado_en', { ascending: false })
          .order('id')
          .range(desde, hasta),
      ),
      // La vista catalogo ya marca 'vencida' según el plan
      traerTodas<PrendaIndicador>((desde, hasta) =>
        supabase
          .from('catalogo')
          .select('precio_gs, stock, estado, vence_en')
          .eq('vendedor_id', user.id)
          .in('estado', ['activa', 'vencida'])
          .order('id')
          .range(desde, hasta),
      ),
      supabase.from('cuentas_cobro').select('verificada').eq('vendedor_id', user.id).maybeSingle(),
      planDelVendedor(supabase, vendedor),
      supabase.from('ajustes').select('valor').eq('clave', 'dias_prueba').maybeSingle(),
      supabase
        .from('ofertas')
        .select('id', { count: 'exact', head: true })
        .eq('vendedor_id', user.id)
        .eq('estado', 'pendiente')
        .gt('vence_en', new Date().toISOString()),
      supabase.from('faltas').select('*').eq('vendedor_id', user.id).is('anulada_en', null).order('creado_en', { ascending: false }),
      // Visitas y conversión: los mismos números que Estadísticas (0074)
      supabase.rpc('panel_tienda', { p_dias: dias }),
    ]);

  const { codigo: plan, plan: datosPlan, comision, planes } = infoPlan;
  const faltas = (faltasData ?? []) as Falta[];
  const susp = estadoSuspension(vendedor);
  const efectivas = ventas.filter((v) => v.estado !== 'cancelado');
  const vendidoTotal = efectivas.reduce((s, v) => s + v.subtotal_gs, 0);
  const porDespachar = ventas.filter((v) => ESTADOS_POR_COORDINAR.includes(v.estado)).length;
  const publicadas = prendas.filter((p) => p.estado === 'activa').length;
  const vencidas = prendas.length - publicadas;
  const diasRestantes = plan !== 'ninguno' ? Math.ceil((new Date(vendedor.plan_vence_en).getTime() - ahora) / 86400000) : null;

  const faltan = faltantesTienda(vendedor, retiro, datosPlan.muestra_tienda);
  // Sin el pin no se sabe dónde retirar (el comprador ya puede elegir cualquier envío, 0100): se le pide con ventana + aviso fijo
  const faltaPin = !!retiro && 'lat_retiro' in retiro && retiro.lat_retiro == null;
  const faltanRetiro = faltan.filter((f) => f.href === '/vender/ubicacion');
  const insignias = await cargarInsignias(supabase, user.id, {
    prendas,
    ventas,
    ofertas: ofertas ?? 0,
    faltanDatos: faltan.length > 0,
    kycRechazado: vendedor.estado_kyc === 'rechazado',
    sinCuenta: !cuenta,
    clubEstado: vendedor.club_estado,
  });

  // Plan Profesional: el negocio completo, no solo lo de Pasamanos (0105)
  const [resumen, { data: cajaAbierta }, porPagar, { data: finanzas }, { data: crm }] = datosPlan.punto_venta
    ? await Promise.all([
        cargarResumen(supabase),
        supabase.from('caja_turnos').select('abierta_en').eq('vendedor_id', user.id).is('cerrada_en', null).maybeSingle(),
        cargarPorPagar(supabase),
        // Ganancia neta del mes, con gastos y sueldos (0107)
        supabase.rpc('finanzas_negocio', { p_desde: `${hoyPy().slice(0, 7)}-01`, p_hasta: ultimoDia(hoyPy().slice(0, 7)) }),
        // Cumpleaños, fechas especiales e inactivos (0108)
        supabase.rpc('resumen_clientes'),
      ])
    : [null, { data: null }, null, { data: null }, { data: null }];
  const clientes = crm as ResumenClientes | null;
  const f = finanzas as Finanzas | null;
  const neta = f ? f.ventas - f.costo - f.comisiones - f.gastos : null;
  const cajaSinCerrar = !!cajaAbierta && ahora - new Date(cajaAbierta.abierta_en).getTime() > 24 * 3600_000;
  if (resumen) {
    if (resumen.por_reponer) insignias.inventario = { tipo: 'pendiente', n: resumen.por_reponer };
    if (resumen.cuotas_vencidas + resumen.cuotas_proximas) insignias.cobranzas = { tipo: 'pendiente', n: resumen.cuotas_vencidas + resumen.cuotas_proximas };
    if (porPagar && porPagar.pagos_vencidos + porPagar.pagos_proximos) insignias.compras = { tipo: 'pendiente', n: porPagar.pagos_vencidos + porPagar.pagos_proximos };
    const gastosPorVencer = (porPagar?.gastos_vencidos ?? 0) + (porPagar?.gastos_proximos ?? 0);
    if (gastosPorVencer) insignias.gastos = { tipo: 'pendiente', n: gastosPorVencer };
    // Se suman a los mensajes sin leer
    if (clientes?.fechas_hoy) insignias.clientes = { tipo: 'pendiente', n: clientes.fechas_hoy + (insignias.clientes?.tipo === 'pendiente' ? insignias.clientes.n : 0) };
    if (cajaSinCerrar) insignias.caja = { tipo: 'alerta' };
  }

  // Avisos, del más importante al menos importante (se ven los dos primeros)
  const avisos: AvisoPanel[] = [];
  if (searchParams.guardado) avisos.push({ id: 'guardado', tipo: 'ok', texto: 'Guardamos tus datos.' });
  if (searchParams.ubicacion && !faltaPin)
    avisos.push({ id: 'ubicacion', tipo: 'ok', texto: '¡Gracias! Guardamos tu ubicación de retiro: quien pase a buscar tus ventas ya sabe a dónde ir.' });
  if (susp.suspendido)
    avisos.push({
      id: 'suspension',
      tipo: 'error',
      texto: (
        <>
          <b>{susp.definitiva ? 'Tu cuenta de vendedor está suspendida de forma definitiva.' : `Tu cuenta de vendedor está suspendida hasta el ${fecha(susp.hasta)}.`}</b>{' '}
          Tus prendas no se muestran y no podés publicar, porque {faltas.length === 1 ? 'tenés 1 falta' : `tenés ${faltas.length} faltas`} por publicar prendas que ya no tenías.
          Lo que ya vendiste se entrega y tu saldo se paga igual.
        </>
      ),
    });
  else if (faltas.length > 0)
    avisos.push({
      id: 'faltas',
      tipo: 'alerta',
      texto: (
        <>
          <b>{NOMBRE_SANCION[faltas[0].sancion]}: tenés {faltas.length === 1 ? '1 falta' : `${faltas.length} faltas`}.</b>{' '}
          {faltas[0].nota ? `${faltas[0].nota}. ` : ''}Publicá solo lo que tenés disponible y pausá lo que vendas por otro lado.
          Con 2 faltas la cuenta se suspende 7 días y con 3, de forma definitiva.
        </>
      ),
    });
  if (vendedor.estado_kyc === 'rechazado')
    avisos.push({
      id: 'kyc',
      tipo: 'error',
      href: '/vender/datos',
      texto: <>No pudimos verificar tus datos{vendedor.motivo_rechazo ? `: ${vendedor.motivo_rechazo}` : ''}. <b>Actualizalos acá.</b></>,
    });
  if (diasRestantes !== null && diasRestantes <= 3)
    avisos.push({
      id: 'plan',
      tipo: 'alerta',
      href: '/vender/suscripcion',
      texto: <><b>Tu plan {datosPlan.nombre} vence en {diasRestantes} {diasRestantes === 1 ? 'día' : 'días'}.</b> Confirmá tu suscripción.</>,
    });
  if (porDespachar > 0)
    avisos.push({
      id: 'despachar',
      tipo: 'info',
      href: '/vender/pedidos?ver=coordinar',
      texto: (
        <><b>Tenés {porDespachar} {porDespachar === 1 ? 'venta' : 'ventas'} para despachar.</b> Logística te escribe por WhatsApp para coordinar el retiro.</>
      ),
    });
  if (ofertas)
    avisos.push({
      id: 'ofertas',
      tipo: 'alerta',
      href: '/vender/ofertas',
      texto: <><b>{ofertas === 1 ? 'Tenés 1 oferta de precio' : `Tenés ${ofertas} ofertas de precio`} esperando respuesta.</b> Aceptar o rechazar.</>,
    });
  if (faltanRetiro.length)
    avisos.push({
      id: 'retiro',
      tipo: 'alerta',
      href: '/vender/ubicacion',
      texto: <><b className="underline">Completá {enumerar(faltanRetiro.map((f) => f.texto))}</b> para que el envío pase a buscar tus ventas.</>,
    });
  if (vencidas)
    avisos.push({
      id: 'vencidas',
      tipo: 'alerta',
      href: '/vender/prendas?ver=vencidas',
      texto: <><b>{vencidas === 1 ? 'Tenés 1 publicación vencida que ya no se ve.' : `Tenés ${vencidas} publicaciones vencidas que ya no se ven.`}</b> Republicalas para que vuelvan al catálogo.</>,
    });
  if (!vendedor.departamento)
    avisos.push({ id: 'departamento', tipo: 'alerta', href: '/vender/datos', texto: <><b className="underline">Completá tu departamento</b> para que sepamos de dónde salen tus envíos.</> });
  if (vendedor.estado_kyc === 'pendiente')
    avisos.push({ id: 'kyc', tipo: 'info', texto: 'Estamos revisando tu cédula y tu cuenta. Ya podés publicar; vas a poder cobrar cuando te aprobemos.' });
  if (cuenta && !cuenta.verificada && vendedor.estado_kyc === 'aprobado')
    avisos.push({ id: 'cuenta', tipo: 'info', texto: 'Estamos verificando tu nueva cuenta de cobro.' });
  if (datosPlan.muestra_tienda && !vendedor.foto_perfil && !vendedor.foto_portada)
    avisos.push({ id: 'fotos', tipo: 'info', href: '/vender/tienda#fotos', texto: <><b>Poné tu logo y la portada de tu tienda.</b> Salen en tu página y en las tarjetas de tiendas.</> });

  const estadoTienda = susp.suspendido
    ? { texto: 'Suspendida', clase: 'bg-white text-error' }
    : vendedor.estado_kyc === 'aprobado'
      ? { texto: 'Activa', clase: 'bg-lima text-violeta-800' }
      : vendedor.estado_kyc === 'rechazado'
        ? { texto: 'Revisá tus datos', clase: 'bg-white text-error' }
        : { texto: 'En revisión', clase: 'bg-white/20 text-white' };

  const sinDescuentos = !Number(vendedor.descuento_2_pct) && !Number(vendedor.descuento_3_pct) && !Number(vendedor.descuento_4_pct);
  const promos: Promo[] = [
    {
      id: 'multiplica',
      titulo: 'Pasamanos Multiplica',
      href: '/vender/multiplica',
      texto: !datosPlan.descuento_cantidad ? 'No incluido en tu plan' : sinDescuentos ? 'Activá descuentos por llevar varias prendas y vendé más por compra' : 'Tus descuentos por llevar varias prendas',
    },
    {
      id: 'club',
      titulo: 'Beneficios Club',
      href: '/vender/club',
      texto: vendedor.club_estado === 'aprobada' ? 'Sos Tienda Club: armá descuentos para los socios' : plan === 'pro' ? 'Pedí la entrada al Club y ganá visibilidad' : `Pasamanos Club, con el plan ${planes.pro.nombre}`,
    },
    { id: 'bancos', titulo: 'Campañas bancarias', href: '/vender/campanas-bancarias', texto: plan === 'pro' ? 'Sumate a promociones de bancos y cooperativas' : `Con el plan ${planes.pro.nombre}` },
    { id: 'ads', titulo: 'Pasamanos Ads', href: '/anunciar', texto: plan === 'pro' || plan === 'emprende' ? 'Patrocinados con el descuento de tu plan' : 'Que tus productos se vean primero' },
    { id: 'emprende', titulo: 'Pasamanos Emprende', href: '/vender/emprende', texto: 'Financiá tu mercadería y hacé tus números' },
  ];
  const visitas = visitasData ? { visitas: Number(visitasData.vistas_productos) || 0, vendidos: Number(visitasData.productos_vendidos) || 0 } : null;

  return (
    <div className="contenedor max-w-4xl pt-3 md:pt-8">
      <ActualizarSolo generado={ahora} />
      {faltaPin && <PedirUbicacion />}

      <section className="rounded-[24px] bg-degrade-violeta p-4 text-white shadow-flotante md:p-6" aria-label="Mi tienda">
        <div className="flex items-center gap-3">
          <Link href="/vender/tienda#fotos" className="relative shrink-0" aria-label="Cambiar logo y portada">
            <AvatarTienda alias={vendedor.alias} foto={vendedor.foto_perfil} className="h-12 w-12 rounded-full border-2 border-white/80 bg-lila text-lg text-violeta" />
            <span className="absolute -bottom-1 -right-1 grid h-5 w-5 place-items-center rounded-full border-2 border-white bg-violeta text-white">
              <Camera className="h-2.5 w-2.5" aria-hidden />
            </span>
          </Link>
          <div className="min-w-0 flex-1">
            <p className="text-[12px] leading-tight text-white/75">Mi tienda</p>
            <h1 className="flex min-w-0 items-center gap-1.5 text-[clamp(18px,5.4vw,24px)] font-extrabold leading-tight">
              {datosPlan.muestra_tienda ? <Link href={`/tienda/${vendedor.slug}`} className="truncate">{vendedor.alias}</Link> : <span className="truncate">{vendedor.alias}</span>}
              {vendedor.estado_kyc === 'aprobado' && <BadgeCheck className="h-5 w-5 shrink-0 text-lila" aria-label="Verificada" />}
            </h1>
          </div>
          <span className={`flex h-8 shrink-0 items-center gap-1 rounded-full px-3 text-[12px] font-extrabold ${estadoTienda.clase}`}>
            {estadoTienda.texto}
            {estadoTienda.texto === 'Activa' && <Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden />}
          </span>
        </div>

        <div className="mt-3 flex flex-wrap items-end justify-between gap-x-2 gap-y-2">
          <div>
            <p className="text-[12.5px] text-white/75">Saldo a cobrar</p>
            <p className="whitespace-nowrap text-[clamp(22px,6.5vw,32px)] font-extrabold leading-tight">{gs(saldo?.disponible_gs ?? 0)}</p>
          </div>
          <Link href="/vender/cobros" className="flex h-10 items-center gap-1 whitespace-nowrap rounded-full border border-white/40 bg-white/10 px-3 text-[12.5px] font-bold transition hover:bg-white/20">
            <Wallet className="hidden h-4 w-4 min-[430px]:block" aria-hidden /> Ver mis cobros <ChevronRight className="h-4 w-4" aria-hidden />
          </Link>
        </div>

        <dl className="mt-3 grid -mx-1 grid-cols-[1.2fr_1.2fr_0.85fr] divide-x divide-white/20 border-t border-white/20 pt-3 text-center">
          {[
            ['Retenido', gs(saldo?.retenido_gs ?? 0)],
            ['Vendido', gs(vendidoTotal)],
            ['Publicadas', String(publicadas)],
          ].map(([titulo, valor]) => (
            <div key={titulo} className="min-w-0 px-1">
              <dt className="text-[11.5px] text-white/75">{titulo}</dt>
              <dd className="whitespace-nowrap text-[clamp(11px,3.5vw,17px)] font-extrabold">{valor}</dd>
            </div>
          ))}
        </dl>
      </section>

      <AvisosPanel avisos={avisos} />

      {resumen && <ResumenNegocioPanel r={resumen} porPagar={porPagar} neta={neta} />}
      {resumen && <Herramientas insignias={insignias} negocio />}
      {resumen && <AlertasNegocio r={resumen} porPagar={porPagar} cajaSinCerrar={cajaSinCerrar} clientes={clientes} />}

      <Indicadores titulo={resumen ? 'En Pasamanos' : undefined} prendas={prendas} ventas={efectivas} comisionPct={comision} periodo={searchParams.periodo ?? '30'} ahora={ahora} visitas={visitas} />

      {!resumen && <Herramientas insignias={insignias} />}

      <Promociones promos={promos} />

      <EstadisticasVentas ventas={efectivas} ahora={ahora} publicadas={publicadas} vencidas={vencidas} sinDescuentos={datosPlan.descuento_cantidad && sinDescuentos} tienda={datosPlan.muestra_tienda ? vendedor.slug : null} />

      <section id="ventas" className="mt-6 scroll-mt-20" aria-labelledby="ventas-titulo">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 id="ventas-titulo" className="text-[clamp(16px,4.6vw,18px)] font-extrabold text-tinta">Tus últimas ventas</h2>
          {ventas.length > 0 && (
            <Link href="/vender/pedidos" className="-mr-2 flex h-10 items-center gap-1 px-2 text-[13px] font-bold text-violeta">
              Ver todas <ChevronRight className="h-4 w-4" aria-hidden />
            </Link>
          )}
        </div>
        {ventas.length ? (
          <ul className="tarjeta divide-y divide-violeta-100 px-3.5">
            {ventas.slice(0, 3).map((v) => {
              const e = ESTADOS_PEDIDO[v.estado];
              return (
                <li key={v.id}>
                  <Link href={`/vender/ventas/${v.id}`} className="flex items-center gap-3 py-3">
                    <img src={urlFoto(v.pedido_items[0]?.foto)} alt="" className="h-12 w-12 shrink-0 rounded-xl object-cover" />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline gap-2">
                        <span className="min-w-0 flex-1 truncate text-[14px] font-bold text-tinta">{v.pedido_items.map((i) => i.titulo).join(', ')}</span>
                        <b className="shrink-0 text-[13px] text-tinta">{gs(v.subtotal_gs)}</b>
                      </span>
                      <span className="mt-1 flex items-center gap-2">
                        <Etiqueta tono={e?.tono}>{e?.nombre}</Etiqueta>
                        <span className="min-w-0 flex-1 truncate text-right text-[12px] text-carbon-500">
                          {nombreEnvio(v.metodo_envio)}
                          {v.ciudad_destino && ` a ${v.ciudad_destino}`}
                        </span>
                      </span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="tarjeta p-4 text-[13px] text-carbon-500">Cuando vendas, acá ves cada pedido y en qué paso está.</p>
        )}
        <p className="mt-3 rounded-2xl bg-lavanda p-3.5 text-[12.5px] leading-snug text-violeta-700">
          Lo que vendés queda <b>retenido</b> hasta que el comprador recibe la prenda. Después pasa a <b>saldo a cobrar</b> y te lo transferimos en la próxima liquidación.
        </p>
        {vendedor.estado_kyc !== 'aprobado' && (
          <p className="mt-3 flex items-center gap-1.5 text-[12px] text-carbon-500"><ShieldAlert className="h-4 w-4 shrink-0" aria-hidden /> Cobrás cuando verifiquemos tu identidad.</p>
        )}
      </section>

      {vendedor.fundadora_desde && vendedor.fundadora_hasta && (
        <TarjetaFundadora
          desde={vendedor.fundadora_desde}
          hasta={vendedor.fundadora_hasta}
          vendidoEnElPeriodo={efectivas
            .filter((x) => x.creado_en >= vendedor.fundadora_desde && x.creado_en <= vendedor.fundadora_hasta)
            .reduce((s, x) => s + x.subtotal_gs, 0)}
          comisionGratis={planes.ninguno.comision_pct}
          comisionPro={planes.pro.comision_pct}
          nombrePro={planes.pro.nombre}
          ahora={ahora}
        />
      )}

      {plan === 'ninguno' ? (
        <SubirDePlan
          actual={datosPlan}
          habitual={planes.emprende}
          profesional={planes.pro}
          publicadas={publicadas}
          vencidas={vencidas}
          puedeProbar={!vendedor.prueba_usada_en}
          diasPrueba={Number(ajustePrueba?.valor) || 15}
        />
      ) : (
        <Link href="/vender/suscripcion" className="tarjeta mt-4 flex items-center gap-3 p-4 text-sm transition hover:bg-lavanda/40">
          <span className="min-w-0 flex-1">
            <span className="block font-bold text-violeta">Plan {datosPlan.nombre} · {comision}% de comisión</span>
            <span className="block text-carbon-500">Vence el {fecha(vendedor.plan_vence_en)} · renovar o cambiar de plan</span>
          </span>
          <ChevronRight className="h-5 w-5 shrink-0 text-violeta" aria-hidden />
        </Link>
      )}
    </div>
  );
}
