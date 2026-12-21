import Link from 'next/link';
import { gs } from '@/lib/format';
import { etiquetaPeriodo, finPeriodo, gsCorto, mil, n, type Metrica, type PuntoSerie } from '@/lib/analisis';

type Props = {
  serie: PuntoSerie[];
  metrica: Metrica;
  agrupar: string;
  /** Dirección para filtrar a un período (clic en la barra) */
  enlacePeriodo: (desde: string, hasta: string) => string;
};

/** Barras por día/semana/mes. Cada barra es un enlace: al tocarla, todo el tablero se filtra a ese período. */
export function Grafico({ serie, metrica, agrupar, enlacePeriodo }: Props) {
  const valores = serie.map((p) => n(p[metrica]));
  const max = Math.max(...valores, 0);
  const esPlata = metrica === 'monto';
  const fmt = (v: number) => (esPlata ? gs(v) : mil(v));
  const total = valores.reduce((s, v) => s + v, 0);
  // Cada cuántas barras se escribe la fecha abajo (para que no se pisen)
  const paso = Math.max(1, Math.ceil(serie.length / 10));

  if (!serie.length) return null;
  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between text-[12px] text-carbon-500">
        <span>
          Total del período: <b className="text-tinta">{fmt(total)}</b>
          {serie.length > 1 && <> · promedio {esPlata ? gs(total / serie.length) : mil(total / serie.length)} por {agrupar === 'dia' ? 'día' : agrupar}</>}
        </span>
        <span>máx. {esPlata ? `Gs. ${gsCorto(max)}` : mil(max)}</span>
      </div>
      <div className="relative">
        <div className="pointer-events-none absolute inset-x-0 top-0 border-t border-dashed border-carbon/10" />
        <div className="flex h-44 items-end gap-[2px] border-b border-carbon/15">
          {serie.map((p, i) => {
            const v = valores[i];
            const alto = max > 0 ? Math.max((v / max) * 100, v > 0 ? 2 : 0) : 0;
            const fin = finPeriodo(p.inicio, agrupar);
            return (
              <Link
                key={p.inicio}
                href={enlacePeriodo(p.inicio, fin)}
                aria-label={`${etiquetaPeriodo(p.inicio, agrupar, true)}: ${fmt(v)}`}
                className="group relative flex h-full min-w-0 flex-1 items-end rounded-t-[4px] hover:bg-violeta-50"
              >
                <span className="block w-full rounded-t-[4px] bg-violeta group-hover:bg-violeta-700" style={{ height: `${alto}%` }} />
                <span className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 whitespace-nowrap rounded-lg bg-tinta px-2 py-1 text-[11px] font-semibold text-white shadow group-hover:block">
                  {etiquetaPeriodo(p.inicio, agrupar, true)} · {fmt(v)}
                </span>
              </Link>
            );
          })}
        </div>
        <div className="mt-1 flex gap-[2px] text-[10px] text-carbon-500">
          {serie.map((p, i) => (
            <span key={p.inicio} className="min-w-0 flex-1 overflow-visible whitespace-nowrap text-center">
              {i % paso === 0 ? etiquetaPeriodo(p.inicio, agrupar) : ''}
            </span>
          ))}
        </div>
      </div>
      <p className="text-[11px] text-carbon-500">Tocá una barra para ver solo ese {agrupar === 'dia' ? 'día' : agrupar === 'semana' ? 'semana' : 'mes'} en todo el tablero y en el detalle.</p>
    </div>
  );
}
