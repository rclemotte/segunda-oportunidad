import Link from 'next/link';
import { cuentaTransferencia } from '@/lib/transferencia';
import { redirect } from 'next/navigation';
import { requerirSesion } from '@/lib/sesion';
import { requerirContrato } from '@/lib/contrato';
import { fecha, gs } from '@/lib/format';
import { CODIGOS_PLAN, PLANES_PAGOS, diaMesPromo, nombrePlan, type PlanPago } from '@/lib/catalogo';
import { planDelVendedor } from '@/lib/planes';
import { Aviso } from '@/components/ui/Aviso';
import { Titulo } from '@/components/ui/Titulo';
import { FormSuscripcion } from './FormSuscripcion';
import { BotonPrueba } from './BotonPrueba';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Planes' };

type Pago = { id: string; plan: PlanPago; monto_gs: number; estado: string; motivo_rechazo: string | null; creado_en: string };

export default async function Suscripcion({ searchParams }: { searchParams: { enviado?: string; plan?: string; prueba?: string; nuevo?: string; gratis?: string } }) {
  const { supabase, user } = await requerirSesion('/vender/suscripcion');
  await requerirContrato(supabase, '/vender/suscripcion');
  const { data: vendedor } = await supabase.from('vendedores').select('plan, plan_vence_en, prueba_usada_en').eq('perfil_id', user.id).maybeSingle();
  if (!vendedor) redirect('/vender');

  const [{ data: ajustes }, { data: pagos }, info] = await Promise.all([
    supabase.from('ajustes').select('clave, valor').in('clave', ['dias_suscripcion', 'dias_prueba']),
    supabase.from('pagos_suscripcion').select('id, plan, monto_gs, estado, motivo_rechazo, creado_en').eq('vendedor_id', user.id).order('creado_en', { ascending: false }).limit(10),
    planDelVendedor(supabase, vendedor),
  ]);
  const a = Object.fromEntries((ajustes ?? []).map((x) => [x.clave, Number(x.valor)]));
  const dias = a.dias_suscripcion ?? 30;
  const diasPrueba = a.dias_prueba ?? 15;
  const { codigo: plan, planes, tope } = info;
  const planPrueba = diasPrueba > 0 ? CODIGOS_PLAN.map((c) => planes[c]).find((p) => p.prueba && p.codigo !== 'ninguno') : undefined;
  // Se ofrecen los planes visibles, y el actual aunque esté oculto (para poder renovarlo)
  const ofrecidos = CODIGOS_PLAN.filter((c) => planes[c].visible || c === plan);
  const primeroPago = (ofrecidos.find((c) => c !== 'ninguno') ?? 'emprende') as PlanPago;
  const lista = (pagos ?? []) as Pago[];
  const enRevision = lista.find((p) => p.estado === 'en_revision');
  // En prueba: usó la prueba, tiene un plan pago y no pagó nada aprobado desde entonces
  const enPrueba =
    !!vendedor.prueba_usada_en &&
    plan !== 'ninguno' &&
    !lista.some((p) => p.estado === 'aprobado' && p.creado_en >= vendedor.prueba_usada_en!);
  const puedeProbar = !!planPrueba && !vendedor.prueba_usada_en && plan === 'ninguno';
  const ultimoRechazo = lista[0]?.estado === 'rechazado' ? lista[0] : null;
  const pedido =
    PLANES_PAGOS.includes(searchParams.plan as PlanPago) && ofrecidos.includes(searchParams.plan as PlanPago) ? (searchParams.plan as PlanPago) : null;

  const cuenta = cuentaTransferencia();

  return (
    <div className="contenedor max-w-5xl pt-4 md:pt-8">
      <Titulo titulo="Planes para tu tienda" subtitulo="Cuanto más alto el plan, menos comisión y más herramientas" volver="/vender" />

      <div className="mb-5 space-y-3">
        {plan === 'ninguno' ? (
          <Aviso tipo="info">
            Estás en el plan <b>{planes.ninguno.nombre}</b>: {planes.ninguno.comision_pct}% de comisión y tus productos salen como “Vendedor de Pasamanos”.
            Con un plan pago bajás la comisión y tenés tu tienda propia con link para compartir e inventario; con {planes.pro.nombre} sumás punto de venta, caja y clientes.
          </Aviso>
        ) : enPrueba ? (
          <Aviso tipo="alerta">
            Estás en tu <b>prueba gratis del plan {planes[plan].nombre}</b> hasta el <b>{fecha(vendedor.plan_vence_en)}</b>. Para seguir después, elegí un plan y
            mandá la transferencia de abajo: si es {planes[plan].nombre}, los días se suman al final de la prueba.
          </Aviso>
        ) : (
          <Aviso tipo="ok">
            Tenés el plan <b>{planes[plan].nombre}</b> hasta el <b>{fecha(vendedor.plan_vence_en)}</b>. Si renovás el mismo plan antes, se suman los días; si
            cambiás de plan, el nuevo empieza el día que validamos el pago.
          </Aviso>
        )}
        {tope > 0 && (
          <Aviso tipo="ok">
            <b>Promoción de lanzamiento:</b> la comisión máxima es {tope}% en todos los planes.
          </Aviso>
        )}
        {searchParams.nuevo && pedido && plan === 'ninguno' && (
          <Aviso tipo="ok">
            ¡Listo, ya sos vendedor!{' '}
            {planes[pedido].gratis_vigente ? (
              <>
                El plan <b>{planes[pedido].nombre}</b> es gratis hasta el {diaMesPromo(planes[pedido].gratis_hasta)}, sin transferencia:{' '}
                <a href="#activar" className="font-bold underline">activalo acá</a>.
              </>
            ) : (
              <>
                Ahora activá el plan <b>{planes[pedido].nombre}</b>
                {puedeProbar && planPrueba?.codigo === pedido ? ' empezando la prueba gratis, o' : ''} mandando la transferencia de abajo.
              </>
            )}{' '}
            Mientras tanto ya podés publicar con el plan {planes.ninguno.nombre}:{' '}
            <Link href="/vender/publicar?bienvenida=1" className="font-bold underline">publicar mi primera prenda</Link>.
          </Aviso>
        )}
        {searchParams.prueba && <Aviso tipo="ok">¡Listo! Tu prueba gratis del plan {planes[plan].nombre} ya está activa: ya tenés todas sus herramientas.</Aviso>}
        {searchParams.gratis && <Aviso tipo="ok">¡Listo! Tu plan {planes[plan].nombre} ya está activo, sin mensualidad hasta el {fecha(vendedor.plan_vence_en)}.</Aviso>}
        {searchParams.enviado && <Aviso tipo="ok">Recibimos tu comprobante. Te avisamos apenas validemos la transferencia.</Aviso>}
        {ultimoRechazo && (
          <Aviso tipo="error">
            No pudimos validar tu último pago{ultimoRechazo.motivo_rechazo ? `: ${ultimoRechazo.motivo_rechazo}` : ''}. Podés enviar otro comprobante.
          </Aviso>
        )}
      </div>

      {puedeProbar && !enRevision && (
        <div className="mb-5">
          <BotonPrueba dias={diasPrueba} plan={planPrueba!.nombre} comision={planPrueba!.comision_pct} posVenta={planPrueba!.punto_venta} />
          <p className="mt-4 text-center text-[12px] font-bold uppercase tracking-wide text-carbon-500">o suscribite directamente</p>
        </div>
      )}

      {enRevision ? (
        <Aviso tipo="alerta">
          Estamos validando tu transferencia de {gs(enRevision.monto_gs)} para el plan {nombrePlan(enRevision.plan)} (enviada el {fecha(enRevision.creado_en)}).
        </Aviso>
      ) : (
        <FormSuscripcion
          usuarioId={user.id}
          planes={planes}
          ofrecidos={ofrecidos}
          prueba={puedeProbar && planPrueba ? { codigo: planPrueba.codigo, dias: diasPrueba } : null}
          planActual={plan}
          dias={dias}
          cuenta={cuenta}
          planInicial={pedido ?? (plan === 'ninguno' ? primeroPago : plan)}
        />
      )}
    </div>
  );
}
