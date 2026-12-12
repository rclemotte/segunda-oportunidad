'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, Lock, Send } from 'lucide-react';
import { fechaHora, gs } from '@/lib/format';
import { ESTADOS_INCIDENCIA, TIPOS_INCIDENCIA, nombreActor, type Incidencia } from '@/lib/envios';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { comentarIncidencia, resolverIncidencia } from '@/app/incidencias/actions';

/** Expediente de una incidencia: historial, comentarios y (para el admin) la resolución. */
export function Expediente({ inc, admin = false, firmados = {} }: { inc: Incidencia; admin?: boolean; firmados?: Record<string, string> }) {
  const router = useRouter();
  const [texto, setTexto] = useState('');
  const [estado, setEstado] = useState(inc.estado === 'abierta' ? 'en_gestion' : 'resuelta');
  const [resolucion, setResolucion] = useState('');
  const [compensacion, setCompensacion] = useState('');
  const [error, setError] = useState('');
  const [pendiente, start] = useTransition();
  const abierta = ['abierta', 'en_gestion'].includes(inc.estado);
  const est = ESTADOS_INCIDENCIA[inc.estado];

  function correr(fn: () => Promise<{ error?: string }>, ok: () => void) {
    setError('');
    start(async () => {
      const r = await fn();
      if (r.error) setError(r.error);
      else ok();
      router.refresh();
    });
  }

  return (
    <div className="rounded-2xl border-2 border-violeta/10 p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <p className="mr-auto font-extrabold text-violeta">Incidencia #{inc.numero} · {TIPOS_INCIDENCIA[inc.tipo]?.nombre ?? inc.tipo}</p>
        {inc.suspende_liquidacion && abierta && (
          <Etiqueta tono="alerta"><Lock className="mr-1 h-3 w-3" /> Liquidación suspendida</Etiqueta>
        )}
        <Etiqueta tono={est?.tono}>{est?.nombre}</Etiqueta>
      </div>
      {inc.monto_afectado_gs > 0 && <p className="mt-1 text-[12px] text-carbon-500">Importe afectado: {gs(inc.monto_afectado_gs)}</p>}
      <ol className="mt-2 space-y-1.5 border-l-2 border-violeta/15 pl-3">
        {[...inc.incidencia_eventos].sort((a, b) => a.creado_en.localeCompare(b.creado_en)).map((ev, i) => (
          <li key={i}>
            <span className="text-[12px] text-carbon-500">{fechaHora(ev.creado_en)} · <b className="text-carbon">{nombreActor(ev.actor_rol)}</b></span>
            <span className="block">{ev.texto}</span>
            {ev.evidencias?.map((f) =>
              firmados[f] ? <a key={f} href={firmados[f]} target="_blank" rel="noreferrer" className="mr-2 text-[12px] font-bold text-violeta underline">evidencia</a> : null,
            )}
          </li>
        ))}
      </ol>
      {inc.resolucion && !abierta && <p className="mt-2 rounded-xl bg-ok-bg p-2 text-ok">{inc.resolucion}</p>}

      {abierta && (
        <div className="mt-3 flex gap-2">
          <input value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={1000} placeholder="Agregar un comentario o novedad" className="campo h-10 flex-1" />
          <button type="button" disabled={pendiente || !texto.trim()} onClick={() => correr(() => comentarIncidencia(inc.id, texto), () => setTexto(''))} className="btn-secundario h-10 px-3" aria-label="Enviar">
            {pendiente ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          </button>
        </div>
      )}

      {admin && abierta && (
        <div className="mt-3 grid gap-2 rounded-xl bg-fondo p-2 sm:grid-cols-[150px_1fr_180px_auto]">
          <select value={estado} onChange={(e) => setEstado(e.target.value)} className="campo h-10" aria-label="Nuevo estado">
            <option value="en_gestion">En gestión</option>
            <option value="resuelta">Resuelta</option>
            <option value="descartada">Descartada</option>
          </select>
          <input value={resolucion} onChange={(e) => setResolucion(e.target.value)} placeholder="Cómo se resolvió (lo ven las partes)" className="campo h-10" />
          <input value={compensacion} onChange={(e) => setCompensacion(e.target.value.replace(/\D/g, ''))} inputMode="numeric" placeholder="Compensación Gs." className="campo h-10" />
          <button
            type="button"
            disabled={pendiente}
            onClick={() => correr(() => resolverIncidencia(inc.id, estado, resolucion, Number(compensacion) || 0), () => setResolucion(''))}
            className="btn-primario h-10 px-4"
          >
            Guardar
          </button>
        </div>
      )}
      {error && <p className="mt-2 text-error">{error}</p>}
    </div>
  );
}
