import Link from 'next/link';
import { X } from 'lucide-react';
import { gs } from '@/lib/format';
import { gsCorto, mil, n } from '@/lib/analisis';

export type FilaCorte = {
  clave: string;
  nombre: string;
  /** Lo que mide la barra */
  valor: number;
  /** Texto chico a la derecha (ventas, monto…) */
  nota?: string;
  href: string;
};

/**
 * Un corte del negocio (edad, género, departamento…): barras horizontales.
 * Cada fila es un enlace que agrega ese filtro; la elegida se marca y tiene una ✕ para sacarla.
 */
export function Corte({
  titulo,
  medida,
  filas,
  elegido,
  quitar,
  plata,
}: {
  titulo: string;
  medida: string;
  filas: FilaCorte[];
  elegido?: string;
  quitar: string;
  plata?: boolean;
}) {
  const max = Math.max(1, ...filas.map((f) => n(f.valor)));
  const total = filas.reduce((s, f) => s + n(f.valor), 0);
  return (
    <section className="tarjeta space-y-3 p-4">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="font-extrabold text-tinta">{titulo}</h3>
        {elegido ? (
          <Link href={quitar} className="flex items-center gap-1 text-[12px] font-bold text-violeta">
            <X className="h-3.5 w-3.5" /> Ver todos
          </Link>
        ) : (
          <span className="text-[11px] text-carbon-500">{medida}</span>
        )}
      </div>
      {filas.length === 0 ? (
        <p className="text-sm text-carbon-500">Sin datos con estos filtros.</p>
      ) : (
        <ul className="space-y-1">
          {filas.map((f) => {
            const activo = elegido === f.clave;
            const v = n(f.valor);
            return (
              <li key={f.clave}>
                <Link
                  href={activo ? quitar : f.href}
                  className={`grid grid-cols-[minmax(80px,32%)_1fr_auto] items-center gap-x-2 rounded-lg px-1.5 py-1 text-sm hover:bg-violeta-50 ${activo ? 'bg-violeta-100' : ''} ${elegido && !activo ? 'opacity-50' : ''}`}
                >
                  <span className="truncate text-carbon-500" title={f.nombre}>{f.nombre}</span>
                  <span className="h-2 overflow-hidden rounded-full bg-carbon/5">
                    <span className="block h-full rounded-full bg-violeta" style={{ width: `${(v / max) * 100}%` }} />
                  </span>
                  <span className="whitespace-nowrap text-right font-semibold text-tinta">
                    {plata ? `Gs. ${gsCorto(v)}` : mil(v)}
                    {!plata && total > 0 && v > 0 && <span className="text-[11px] font-normal text-carbon-500"> {Math.round((v / total) * 100)}%</span>}
                  </span>
                  {f.nota && <span className="col-span-2 col-start-2 -mt-1 text-[11px] text-carbon-500">{f.nota}</span>}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export const notaVentas = (ventas: number, monto: number) => (n(ventas) > 0 ? `${mil(n(ventas))} vend. · ${gs(n(monto))}` : '');
