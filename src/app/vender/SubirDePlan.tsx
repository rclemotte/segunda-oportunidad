import Link from 'next/link';
import { ArrowRight, Check, Gift } from 'lucide-react';
import { gs } from '@/lib/format';
import { diaMesPromo, type Plan } from '@/lib/catalogo';

/**
 * Invitación a pasar de Ocasional a Habitual o Profesional (pedido de Ángel: "nadie se pone
 * Profesional porque no se ve"). Va arriba en el panel del vendedor Ocasional.
 */
export function SubirDePlan({
  actual,
  habitual,
  profesional,
  publicadas,
  vencidas,
  puedeProbar,
  diasPrueba,
}: {
  actual: Plan;
  habitual: Plan;
  profesional: Plan;
  publicadas: number;
  vencidas: number;
  puedeProbar: boolean;
  diasPrueba: number;
}) {
  const max = actual.max_productos ?? 0;
  const uso = max ? Math.min(100, Math.round((publicadas / max) * 100)) : 0;
  // El motivo más concreto para subir, según cómo viene usando Pasamanos
  const motivo =
    max && publicadas >= max
      ? `Llegaste al límite de ${max} productos del plan ${actual.nombre}.`
      : max && uso >= 70
        ? `Ya usás ${publicadas} de tus ${max} productos.`
        : vencidas > 0
          ? `Tus publicaciones duran ${actual.dias_publicacion} días: con un plan duran ${habitual.dias_publicacion}.`
          : 'Con un plan tu ropa se ve más y pagás menos comisión.';

  const columnas = [
    {
      plan: habitual,
      puntos: [
        `${habitual.comision_pct}% de comisión (hoy pagás ${actual.comision_pct}%)`,
        habitual.promo_vigente
          ? `Hasta ${habitual.max_productos} productos (promo hasta el ${diaMesPromo(habitual.promo_hasta)})`
          : `Hasta ${habitual.max_productos} productos`,
        'Tu tienda propia con tu nombre',
        `Publicaciones de ${habitual.dias_publicacion} días`,
        ...(habitual.max_destacados ? [`${habitual.max_destacados} producto destacado`] : []),
      ],
    },
    {
      plan: profesional,
      puntos: [
        `${profesional.comision_pct}% de comisión`,
        'Productos ilimitados',
        `${profesional.max_destacados} productos destacados`,
        'Punto de venta, caja y clientes',
        'Mayoristas: revendé sin stock',
      ],
    },
  ];

  return (
    <section className="mt-4 overflow-hidden rounded-[24px] border-2 border-lila bg-white shadow-tarjeta">
      <div className="bg-lila px-5 py-3 text-violeta">
        <p className="text-[12px] font-bold uppercase tracking-wide">Estás en el plan {actual.nombre}</p>
        <p className="text-lg font-extrabold leading-tight">{motivo}</p>
        {max > 0 && (
          <div className="mt-2">
            <div className="h-2 overflow-hidden rounded-full bg-violeta/15">
              <div className="h-full rounded-full bg-violeta" style={{ width: `${uso}%` }} />
            </div>
            <p className="mt-1 text-[12px] font-semibold">
              {publicadas} de {max} productos publicados
            </p>
          </div>
        )}
      </div>
      <div className="grid gap-3 p-4 sm:grid-cols-2">
        {columnas.map(({ plan, puntos }) => (
          <Link
            key={plan.codigo}
            href={`/vender/suscripcion?plan=${plan.codigo}`}
            className={`rounded-2xl border p-4 transition hover:bg-lavanda/40 ${plan.codigo === 'pro' ? 'border-violeta-600' : 'border-carbon/10'}`}
          >
            <div className="flex items-baseline justify-between gap-2">
              <p className="text-lg font-extrabold text-violeta">{plan.nombre}</p>
              {plan.gratis_vigente ? (
                <p className="text-sm font-bold text-violeta">Gratis hasta el {diaMesPromo(plan.gratis_hasta)}</p>
              ) : (
                <p className="text-sm font-bold">{gs(plan.precio_gs)}<span className="text-[11px] font-semibold text-carbon-500">/mes</span></p>
              )}
            </div>
            {plan.prueba && puedeProbar && (
              <p className="mt-1 inline-flex items-center gap-1 rounded-full bg-lavanda px-2 py-0.5 text-[11px] font-bold text-violeta-600">
                <Gift className="h-3.5 w-3.5" /> {diasPrueba} días gratis
              </p>
            )}
            <ul className="mt-2 space-y-1 text-[13px]">
              {puntos.map((p) => (
                <li key={p} className="flex gap-1.5">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-ok" />
                  {p}
                </li>
              ))}
            </ul>
            <p className="mt-3 inline-flex items-center gap-1 text-sm font-bold text-violeta-600">
              {plan.prueba && puedeProbar ? 'Probar gratis' : plan.gratis_vigente ? `Activar ${plan.nombre} gratis` : `Pasarme a ${plan.nombre}`} <ArrowRight className="h-4 w-4" />
            </p>
          </Link>
        ))}
      </div>
    </section>
  );
}
