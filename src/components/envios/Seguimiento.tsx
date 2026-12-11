import { CheckCircle2, Circle, AlertTriangle } from 'lucide-react';
import { fechaHora } from '@/lib/format';
import { ESTADOS_ENVIO, RECORRIDO, nombreEstadoEnvio } from '@/lib/envios';

type Evento = { estado: string | null; tipo: string; nota: string | null; creado_en: string };

/** Línea de tiempo del envío para comprador y vendedor (sin datos de la otra parte). */
export function Seguimiento({ estado, modalidad, eventos, mostrarNotas = false }: { estado: string; modalidad: string; eventos: Evento[]; mostrarNotas?: boolean }) {
  const pasos = ['preparando', ...RECORRIDO].filter((e) => (modalidad === 'sucursal' ? e !== 'en_reparto' : e !== 'disponible_retiro'));
  const hechos = new Map<string, string>();
  for (const ev of eventos) if (ev.tipo === 'estado' && ev.estado && !hechos.has(ev.estado)) hechos.set(ev.estado, ev.creado_en);
  const idx = pasos.indexOf(estado);
  const incidencias = eventos.filter((ev) => ev.tipo === 'estado' && ev.estado && ESTADOS_ENVIO[ev.estado]?.incidencia);

  return (
    <div className="text-sm">
      <ol className="space-y-1.5">
        {pasos.map((p, i) => {
          const hecho = hechos.has(p) || (idx >= 0 && i <= idx);
          return (
            <li key={p} className={`flex items-center gap-2 ${hecho ? 'text-carbon' : 'text-carbon-300'}`}>
              {hecho ? <CheckCircle2 className="h-4 w-4 text-ok" /> : <Circle className="h-4 w-4" />}
              <span className={p === estado ? 'font-extrabold text-violeta' : ''}>{nombreEstadoEnvio(p)}</span>
              {hechos.get(p) && <span className="ml-auto text-[12px] text-carbon-500">{fechaHora(hechos.get(p))}</span>}
            </li>
          );
        })}
      </ol>
      {incidencias.map((ev, i) => (
        <p key={i} className="mt-2 flex items-start gap-1 rounded-xl bg-alerta-bg p-2 text-alerta">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            <b>{nombreEstadoEnvio(ev.estado)}</b> · {fechaHora(ev.creado_en)}
            {mostrarNotas && ev.nota && <span className="block">{ev.nota}</span>}
          </span>
        </p>
      ))}
    </div>
  );
}
