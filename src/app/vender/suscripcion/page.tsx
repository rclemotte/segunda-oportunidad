import { redirect } from 'next/navigation';
import { requerirSesion } from '@/lib/sesion';
import { fecha, gs } from '@/lib/format';
import { PLANES, planVigente, type PlanPago } from '@/lib/catalogo';
import { Aviso } from '@/components/ui/Aviso';
import { Titulo } from '@/components/ui/Titulo';
import { FormSuscripcion } from './FormSuscripcion';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Suscripción' };

type Pago = { id: string; plan: PlanPago; monto_gs: number; estado: string; motivo_rechazo: string | null; creado_en: string };

export default async function Suscripcion({ searchParams }: { searchParams: { enviado?: string; plan?: string } }) {
  const { supabase, user } = await requerirSesion('/vender/suscripcion');
  const { data: vendedor } = await supabase.from('vendedores').select('plan, plan_vence_en').eq('perfil_id', user.id).maybeSingle();
  if (!vendedor) redirect('/vender');

  const [{ data: ajustes }, { data: pagos }] = await Promise.all([
    supabase.from('ajustes').select('clave, valor').in('clave', ['precio_suscripcion_gs', 'precio_premium_gs', 'dias_suscripcion']),
    supabase.from('pagos_suscripcion').select('id, plan, monto_gs, estado, motivo_rechazo, creado_en').eq('vendedor_id', user.id).order('creado_en', { ascending: false }).limit(10),
  ]);
  const a = Object.fromEntries((ajustes ?? []).map((x) => [x.clave, Number(x.valor)]));
  const precios = { tienda: a.precio_suscripcion_gs ?? 300000, premium: a.precio_premium_gs ?? 500000 };
  const dias = a.dias_suscripcion ?? 30;
  const plan = planVigente(vendedor.plan, vendedor.plan_vence_en);
  const lista = (pagos ?? []) as Pago[];
  const enRevision = lista.find((p) => p.estado === 'en_revision');
  const ultimoRechazo = lista[0]?.estado === 'rechazado' ? lista[0] : null;

  const cuenta = {
    banco: process.env.TRANSFERENCIA_BANCO ?? '',
    titular: process.env.TRANSFERENCIA_TITULAR ?? '',
    numero: process.env.TRANSFERENCIA_CUENTA ?? '',
    documento: process.env.TRANSFERENCIA_DOCUMENTO ?? '',
    alias: process.env.TRANSFERENCIA_ALIAS ?? '',
  };

  return (
    <div className="contenedor max-w-3xl pt-4 md:pt-8">
      <Titulo titulo="Suscripción de tu tienda" subtitulo="Que tus compradores conozcan tu marca" volver="/vender" />

      <div className="mb-5 space-y-3">
        {plan === 'ninguno' ? (
          <Aviso tipo="info">
            Hoy tus prendas se ven en Pasamanos, pero <b>sin el nombre de tu tienda</b>. Con una suscripción aparece tu nombre, tenés página propia y entrás al listado de tiendas.
          </Aviso>
        ) : (
          <Aviso tipo="ok">
            Tenés el plan <b>{PLANES[plan].nombre}</b> hasta el <b>{fecha(vendedor.plan_vence_en)}</b>. Podés renovarlo antes y se suman los días.
          </Aviso>
        )}
        {searchParams.enviado && <Aviso tipo="ok">Recibimos tu comprobante. Te avisamos apenas validemos la transferencia.</Aviso>}
        {ultimoRechazo && (
          <Aviso tipo="error">
            No pudimos validar tu último pago{ultimoRechazo.motivo_rechazo ? `: ${ultimoRechazo.motivo_rechazo}` : ''}. Podés enviar otro comprobante.
          </Aviso>
        )}
      </div>

      {enRevision ? (
        <Aviso tipo="alerta">
          Estamos validando tu transferencia de {gs(enRevision.monto_gs)} para el plan {PLANES[enRevision.plan].nombre} (enviada el {fecha(enRevision.creado_en)}).
        </Aviso>
      ) : (
        <FormSuscripcion
          usuarioId={user.id}
          precios={precios}
          dias={dias}
          cuenta={cuenta}
          planInicial={searchParams.plan === 'premium' || plan === 'premium' ? 'premium' : 'tienda'}
        />
      )}
    </div>
  );
}
