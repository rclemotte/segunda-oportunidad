import Link from 'next/link';
import { AlertCircle, AlertTriangle, ChevronDown, ChevronRight, CheckCircle2, Info } from 'lucide-react';

export type AvisoPanel = { id: string; tipo: 'error' | 'alerta' | 'info' | 'ok'; texto: React.ReactNode; href?: string };

const ESTILOS = {
  error: { c: 'border-error/20 bg-error-bg text-error', i: AlertCircle },
  alerta: { c: 'border-alerta/20 bg-alerta-bg text-alerta', i: AlertTriangle },
  info: { c: 'border-violeta-200 bg-violeta-50 text-violeta-700', i: Info },
  ok: { c: 'border-ok/20 bg-ok-bg text-ok', i: CheckCircle2 },
};
const VISIBLES = 2;

/** Avisos del panel en una línea compacta: se ven los dos más importantes y el resto se despliega. */
export function AvisosPanel({ avisos }: { avisos: AvisoPanel[] }) {
  if (!avisos.length) return null;
  // Para esconder uno solo no vale la pena un botón que ocupa lo mismo
  const corte = avisos.length === VISIBLES + 1 ? avisos.length : VISIBLES;
  const resto = avisos.slice(corte);
  return (
    <div className="mt-3 space-y-2">
      {avisos.slice(0, corte).map((a) => <Fila key={a.id} aviso={a} />)}
      {resto.length > 0 && (
        <details className="group">
          <summary className="flex h-10 cursor-pointer list-none items-center justify-center gap-1 text-[13px] font-bold text-violeta [&::-webkit-details-marker]:hidden">
            <span className="group-open:hidden">Ver {resto.length} avisos más</span>
            <span className="hidden group-open:inline">Ver menos</span>
            <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" aria-hidden />
          </summary>
          <div className="space-y-2">{resto.map((a) => <Fila key={a.id} aviso={a} />)}</div>
        </details>
      )}
    </div>
  );
}

function Fila({ aviso: { tipo, texto, href } }: { aviso: AvisoPanel }) {
  const { c, i: Icono } = ESTILOS[tipo];
  const clase = `flex items-center gap-2.5 rounded-2xl border px-3 py-2.5 text-[13px] font-medium leading-snug ${c}`;
  const dentro = (
    <>
      <Icono className="h-5 w-5 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1">{texto}</span>
      {href && <ChevronRight className="h-4 w-4 shrink-0" aria-hidden />}
    </>
  );
  return href ? <Link href={href} className={clase}>{dentro}</Link> : <div className={clase}>{dentro}</div>;
}
