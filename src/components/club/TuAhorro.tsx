import Link from 'next/link';
import { ChevronRight, PiggyBank } from 'lucide-react';
import { gs } from '@/lib/format';

/** Resultado de public.mi_ahorro() (0045) */
export type Ahorro = {
  total: number;
  anio: number;
  mes: number;
  compras: number;
  por_tipo: Record<string, number>;
  por_mes: { mes: string; gs: number }[];
};

export const NOMBRE_AHORRO: Record<string, string> = {
  propio: 'Precios rebajados',
  multiplica: 'Pasamanos Multiplica',
  club: 'Beneficios Club',
  envio: 'Envíos que pagó la tienda',
  cupon: 'Cupones',
  pasamanos: 'Descuento extra Pasamanos',
  puntos: 'Pagado con puntos',
};
const ORDEN = ['propio', 'multiplica', 'club', 'envio', 'cupon', 'pasamanos', 'puntos'];
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/** "Tu ahorro en Pasamanos": total, este mes y este año; completo con el detalle por tipo y por mes */
export function TuAhorro({ ahorro, compacto = false }: { ahorro: Ahorro | null; compacto?: boolean }) {
  const total = Number(ahorro?.total) || 0;
  if (!ahorro || (compacto && total <= 0)) return null;
  if (compacto) {
    return (
      <Link href="/cuenta/club#ahorro" className="mb-4 flex items-center gap-3 rounded-3xl bg-degrade-violeta px-5 py-4 text-white">
        <PiggyBank className="h-7 w-7 shrink-0 text-lila" />
        <span className="flex-1">
          <span className="block text-[12px] font-bold uppercase tracking-wide text-white/70">Tu ahorro en Pasamanos</span>
          <span className="block text-2xl font-extrabold text-lila">{gs(total)}</span>
          <span className="block text-[12px] text-white/80">
            {gs(Number(ahorro.mes) || 0)} este mes · {ahorro.compras} {ahorro.compras === 1 ? 'compra' : 'compras'}
          </span>
        </span>
        <ChevronRight className="h-5 w-5 text-white/60" />
      </Link>
    );
  }
  const tipos = ORDEN.map((k) => [k, Number(ahorro.por_tipo?.[k]) || 0] as const).filter(([, v]) => v > 0);
  const meses = ahorro.por_mes ?? [];
  const max = Math.max(1, ...meses.map((m) => Number(m.gs) || 0));
  return (
    <section id="ahorro" className="tarjeta space-y-4 p-5">
      <div className="flex items-start gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-lila text-violeta">
          <PiggyBank className="h-6 w-6" />
        </span>
        <div>
          <h2 className="text-[12px] font-bold uppercase tracking-wide text-carbon-500">Tu ahorro en Pasamanos</h2>
          <p className="text-3xl font-extrabold text-violeta">{gs(total)}</p>
          <p className="text-[12px] text-carbon-500">
            {gs(Number(ahorro.mes) || 0)} este mes · {gs(Number(ahorro.anio) || 0)} este año · en {ahorro.compras} {ahorro.compras === 1 ? 'compra' : 'compras'}
          </p>
        </div>
      </div>
      {total <= 0 ? (
        <p className="text-sm text-carbon-500">Todavía no ahorraste: cuando compres con descuentos, beneficios Club o envíos gratis, lo vas a ver acá.</p>
      ) : (
        <>
          <dl className="space-y-2.5 text-sm">
            {tipos.map(([k, v]) => (
              <div key={k}>
                <div className="flex justify-between gap-3">
                  <dt className="text-carbon-500">{NOMBRE_AHORRO[k] ?? k}</dt>
                  <dd className="font-bold text-ok">{gs(v)}</dd>
                </div>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-lavanda">
                  <span className="block h-full rounded-full bg-violeta" style={{ width: `${Math.max(3, Math.round((v / total) * 100))}%` }} />
                </div>
              </div>
            ))}
          </dl>
          {meses.length > 1 && (
            <div>
              <p className="mb-2 text-[12px] font-bold text-carbon-500">Últimos meses</p>
              <div className="flex h-24 items-end gap-1.5">
                {meses.map((m) => (
                  <div key={m.mes} className="flex flex-1 flex-col items-center gap-1" title={`${m.mes}: ${gs(Number(m.gs))}`}>
                    <span className="w-full rounded-t-md bg-violeta/80" style={{ height: `${Math.max(4, Math.round(((Number(m.gs) || 0) / max) * 72))}px` }} />
                    <span className="text-[10px] text-carbon-500">{MESES[Number(m.mes.slice(5, 7)) - 1]}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
