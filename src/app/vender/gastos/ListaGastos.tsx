import Link from 'next/link';
import { ChevronRight, Repeat } from 'lucide-react';
import { debeGasto, diasHasta, nombreCategoriaGasto, type Gasto } from '@/lib/gastos';
import { gs } from '@/lib/format';
import { cuandoVence, diaMes } from '@/lib/ventaLocal';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { IconoGasto } from '@/components/vendedor/IconoGasto';

export function EstadoGasto({ g }: { g: Gasto }) {
  const debe = debeGasto(g);
  if (g.anulado_en) return <Etiqueta tono="error">Anulado</Etiqueta>;
  if (!debe) return <Etiqueta tono="ok">Pagado</Etiqueta>;
  const dias = g.vence_el ? diasHasta(g.vence_el) : null;
  const tono = dias !== null && dias < 0 ? 'error' : dias !== null && dias <= 3 ? 'alerta' : 'violeta';
  return <Etiqueta tono={tono}>{g.pagado_gs ? `Falta ${gs(debe)}` : dias === null ? 'Por pagar' : cuandoVence(dias)}</Etiqueta>;
}

export function ListaGastos({ gastos }: { gastos: Gasto[] }) {
  return (
    <ul className="tarjeta divide-y divide-violeta-100 px-3.5">
      {gastos.map((g) => (
        <li key={g.id}>
          <Link href={`/vender/gastos/${g.id}`} className={`flex items-center gap-3 py-3 ${g.anulado_en ? 'opacity-50' : ''}`}>
            <IconoGasto categoria={g.categoria} />
            <span className="min-w-0 flex-1">
              <span className="flex items-start justify-between gap-2 text-[14px] font-bold leading-tight text-tinta">
                <span className="line-clamp-2 min-w-0">{g.concepto}</span>
                <span className="shrink-0">{gs(g.monto_gs)}</span>
              </span>
              {/* En pantallas angostas el estado baja a su propia línea */}
              <span className="mt-1 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-[12px] text-carbon-500">
                <span className="flex items-center gap-1">
                  {g.empleado_id ? 'Sueldo del mes' : `${nombreCategoriaGasto(g.categoria)} · ${diaMes(g.fecha)}`}
                  {g.recurrente_id && <Repeat className="h-3 w-3 shrink-0" aria-label="Se repite" />}
                </span>
                <EstadoGasto g={g} />
              </span>
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-violeta" aria-hidden />
          </Link>
        </li>
      ))}
    </ul>
  );
}
