import Link from 'next/link';
import { Layers } from 'lucide-react';
import { gs } from '@/lib/format';
import type { Escalones } from '@/lib/descuentos';

/**
 * Pasamanos Multiplica en la ficha (spec §11): solo los % que la tienda tiene activos y su mínimo.
 * No muestra escalones en 0 ni descuentos que no existen.
 */
export function ModuloMultiplica({
  escalones,
  aporte,
  urlVendedor,
}: {
  escalones: Escalones;
  /** Lo que suma Pasamanos (0034), con su mínimo; undefined si no aplica o no hay presupuesto */
  aporte?: { pct_2: number; pct_3: number; pct_4: number; minimo_gs: number };
  urlVendedor: string;
}) {
  const filas = [
    { texto: 'Segunda prenda', pct: escalones.pct_2, extra: aporte?.pct_2 ?? 0 },
    { texto: 'Tercera prenda', pct: escalones.pct_3, extra: aporte?.pct_3 ?? 0 },
    { texto: 'Cuarta y siguientes', pct: escalones.pct_4 ?? 0, extra: aporte?.pct_4 ?? 0 },
  ].filter((f) => f.pct > 0);
  const conAporte = filas.some((f) => f.extra > 0);
  if (!filas.length) return null;
  const minimo = escalones.minimo_gs ?? 0;
  const hasta = escalones.hasta ? new Date(escalones.hasta) : null;

  return (
    <section className="overflow-hidden rounded-2xl border-2 border-violeta/15 bg-white">
      <div className="flex items-center gap-2 bg-violeta px-4 py-2.5 text-white">
        <Layers className="h-5 w-5 text-lima" />
        <p className="font-extrabold">¡Comprá más y ahorrá más!</p>
        <span className="ml-auto rounded-full bg-lima px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-violeta">Pasamanos Multiplica</span>
      </div>
      <div className="space-y-2 p-4">
        <ul className="space-y-1.5">
          {filas.map((f) => (
            <li key={f.texto} className="flex items-center justify-between text-[14px]">
              <span className="text-carbon">{f.texto}</span>
              <span className="rounded-full bg-lima px-2.5 py-0.5 text-[13px] font-extrabold text-violeta">
                {f.extra > 0 ? `hasta ${f.pct + f.extra}% OFF` : `${f.pct}% OFF`}
              </span>
            </li>
          ))}
        </ul>
        <p className="text-[12px] text-carbon-500">
          Llevando varias prendas de esta tienda en la misma compra: la más cara va a precio normal y las demás con descuento.
          {minimo > 0 && <> Se activa desde <b className="text-carbon">{gs(minimo)}</b> en prendas (sin contar el envío).</>}
          {conAporte && (
            <>
              {' '}
              Desde <b className="text-carbon">{gs(aporte!.minimo_gs)}</b> Pasamanos suma su propio descuento al de la tienda (por eso dice “hasta”), mientras dure la promoción.
            </>
          )}
          {hasta && <> Válido hasta el {hasta.toLocaleDateString('es-PY', { day: 'numeric', month: 'long' })}.</>}
        </p>
        <Link href={urlVendedor} className="btn-secundario w-full">
          Ver más productos del vendedor
        </Link>
      </div>
    </section>
  );
}
