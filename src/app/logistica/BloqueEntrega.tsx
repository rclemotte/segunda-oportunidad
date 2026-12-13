'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { BadgeCheck, Bell, CheckCircle2, ExternalLink, FileText, KeyRound, MessageCircle, ShieldAlert, XCircle } from 'lucide-react';
import { fechaHora } from '@/lib/format';
import { linkWhatsapp } from '@/lib/whatsapp';
import { ACREDITADA_POR, ESTADOS_ENTREGA, ROLES_EVENTO, TIPOS_EVENTO, esPdf } from '@/lib/entregas';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { codigoLogistica, registrarWhatsapp, resolverEntrega, verificarEvidencia } from './actions';
import type { PedidoLogistica } from './tipos';

/** Confirmación de entrega dentro de la tarjeta de Logística (y en Admin → Entregas con las decisiones del admin). */
export function BloqueEntrega({ pedido: p, firmados, sitio, admin = false }: { pedido: PedidoLogistica; firmados: Record<string, string>; sitio: string; admin?: boolean }) {
  const router = useRouter();
  const [pendiente, start] = useTransition();
  const [codigo, setCodigo] = useState('');
  const [nota, setNota] = useState('');
  const [error, setError] = useState('');
  const e = p.entrega ?? null;
  const abierta = !e || ['informada', 'pendiente', 'escalada'].includes(e.estado);
  const verificable = !!e?.informada_en && abierta;

  function correr(fn: () => Promise<{ error?: string }>, ok?: () => void) {
    setError('');
    start(async () => {
      const r = await fn();
      if (r.error) setError(r.error);
      else ok?.();
      router.refresh();
    });
  }

  const link = `${sitio}/cuenta/compras/${p.compra_id ?? ''}`;
  const wa = linkWhatsapp(
    p.comprador_telefono,
    `Hola ${p.comprador_nombre.split(' ')[0]}! Te escribo de Pasamanos. El vendedor nos informó que tu compra #${p.compra_numero} ya fue entregada. ¿La recibiste? Confirmalo acá en un minuto: ${link}`,
  );

  return (
    <div className="mt-4 rounded-2xl border-2 border-violeta/15 p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <p className="mr-auto font-extrabold text-violeta">Confirmación de entrega</p>
        {e ? <Etiqueta tono={ESTADOS_ENTREGA[e.estado].tono}>{ESTADOS_ENTREGA[e.estado].nombre}</Etiqueta> : <Etiqueta tono="gris">Sin informar</Etiqueta>}
      </div>

      {e?.informada_en && (
        <div className="mt-2 space-y-1 text-carbon-500">
          <p>
            Informada por el vendedor el <b className="text-carbon">{fechaHora(e.informada_en)}</b>
            {e.entregado_declarado_en && <> · dice que entregó el <b className="text-carbon">{fechaHora(e.entregado_declarado_en)}</b></>}
          </p>
          <p className="flex items-center gap-1"><Bell className="h-4 w-4" /> Avisos al comprador: {e.recordatorios} de 4{e.ultimo_recordatorio_en && ` · último ${fechaHora(e.ultimo_recordatorio_en)}`}</p>
          {e.viaje_id && <p>ID del viaje / guía: <b className="text-carbon">{e.viaje_id}</b></p>}
          {e.enlace && (
            <p>
              Seguimiento:{' '}
              <a href={e.enlace} target="_blank" rel="noreferrer" className="font-bold text-violeta underline">
                abrir <ExternalLink className="inline h-3.5 w-3.5" />
              </a>
            </p>
          )}
          {e.nota && <p>Nota del vendedor: “{e.nota}”</p>}
          {e.archivos.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-1">
              {e.archivos.map((a) =>
                esPdf(a) ? (
                  <a key={a} href={firmados[a]} target="_blank" rel="noreferrer" className="flex h-16 w-16 flex-col items-center justify-center rounded-xl bg-fondo text-[11px] font-bold text-violeta">
                    <FileText className="h-6 w-6" /> PDF
                  </a>
                ) : (
                  <a key={a} href={firmados[a]} target="_blank" rel="noreferrer">
                    <img src={firmados[a]} alt="Evidencia" className="h-16 w-16 rounded-xl object-cover" />
                  </a>
                ),
              )}
            </div>
          )}
        </div>
      )}

      {e?.respuesta && (
        <p className="mt-2 font-semibold text-carbon">
          {TIPOS_EVENTO['respuesta_' + e.respuesta]} · {fechaHora(e.respuesta_en)}
          {e.respuesta_nota && <span className="font-normal text-carbon-500"> — “{e.respuesta_nota}”</span>}
        </p>
      )}
      {e?.acreditada_en && (
        <p className="mt-1 text-carbon-500">
          Recepción acreditada por {ACREDITADA_POR[e.acreditada_por ?? ''] ?? '—'}
          {e.estado === 'revision' && e.revision_hasta && <> · revisión hasta <b className="text-carbon">{fechaHora(e.revision_hasta)}</b></>}
        </p>
      )}
      {e?.motivo && !['liberada'].includes(e.estado) && <p className="mt-1 text-alerta">{e.motivo}</p>}

      <div className="mt-2 flex flex-wrap gap-2 text-[12px]">
        {e?.evidencia_verificada ? (
          <span className="flex items-center gap-1 font-bold text-ok"><BadgeCheck className="h-4 w-4" /> Evidencia verificada</span>
        ) : null}
        <span className={`flex items-center gap-1 font-bold ${p.vendedor_elegible ? 'text-ok' : 'text-carbon-500'}`}>
          {p.vendedor_elegible ? <CheckCircle2 className="h-4 w-4" /> : <ShieldAlert className="h-4 w-4" />}
          {p.vendedor_elegible ? 'Vendedor elegible para validación automática' : 'Vendedor todavía no elegible'}
        </span>
        {(p.codigo_intentos ?? 0) > 0 && <span className="font-bold text-error">{p.codigo_intentos} intento(s) fallido(s) del código</span>}
      </div>

      {verificable && !e?.evidencia_verificada && (
        <div className="mt-3 space-y-2 rounded-xl bg-lavanda/50 p-3">
          <p className="font-bold text-violeta">¿La evidencia prueba que el comprador recibió?</p>
          <p className="text-[12px] text-carbon-500">Que el viaje figure finalizado no alcanza. Buscá foto de la entrega, firma o captura de quien recibió.</p>
          <input className="campo h-10 w-full" value={nota} onChange={(ev) => setNota(ev.target.value)} placeholder="Nota (opcional)" />
          <div className="flex gap-2">
            <button className="btn-acento h-10 flex-1 text-sm" disabled={pendiente} onClick={() => correr(() => verificarEvidencia(p.id, true, nota), () => setNota(''))}>
              <BadgeCheck className="h-4 w-4" /> Evidencia verificada
            </button>
            <button className="btn-secundario h-10 flex-1 text-sm" disabled={pendiente} onClick={() => correr(() => verificarEvidencia(p.id, false, nota), () => setNota(''))}>
              <XCircle className="h-4 w-4" /> No alcanza
            </button>
          </div>
        </div>
      )}

      {abierta && (
        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          <div className="flex flex-1 gap-2">
            <input
              className="campo h-10 flex-1 text-center font-mono tracking-[0.25em]"
              inputMode="numeric"
              placeholder="Código"
              value={codigo}
              onChange={(ev) => setCodigo(ev.target.value.replace(/\D/g, '').slice(0, 6))}
            />
            <button className="btn-secundario h-10 px-3 text-sm" disabled={pendiente || codigo.length !== 6} onClick={() => correr(() => codigoLogistica(p.id, codigo), () => setCodigo(''))}>
              <KeyRound className="h-4 w-4" /> Validar
            </button>
          </div>
          {wa && e?.informada_en && !e.respuesta && (
            <a href={wa} target="_blank" rel="noreferrer" onClick={() => registrarWhatsapp(p.id)} className="btn-secundario h-10 px-3 text-sm">
              <MessageCircle className="h-4 w-4" /> Recordar por WhatsApp
            </a>
          )}
        </div>
      )}

      {admin && e && !['liberada', 'cancelada'].includes(e.estado) && (
        <div className="mt-3 space-y-2 rounded-xl bg-fondo p-3">
          <p className="font-bold text-violeta">Decisión del admin</p>
          <input className="campo h-10 w-full" value={nota} onChange={(ev) => setNota(ev.target.value)} placeholder="Motivo (obligatorio, queda registrado)" />
          <div className="grid gap-2 sm:grid-cols-4">
            <button className="btn-acento h-10 text-sm" disabled={pendiente || !nota.trim()} onClick={() => confirm('¿Liberar el saldo al vendedor?') && correr(() => resolverEntrega(p.id, 'liberar', nota), () => setNota(''))}>Liberar saldo</button>
            <button className="btn-secundario h-10 text-sm" disabled={pendiente || !nota.trim()} onClick={() => correr(() => resolverEntrega(p.id, 'revision', nota), () => setNota(''))}>Acreditar + revisión</button>
            <button className="btn-secundario h-10 text-sm text-error" disabled={pendiente || !nota.trim()} onClick={() => confirm('¿Cancelar el pedido? El saldo del vendedor se anula y hay que devolverle la plata al comprador.') && correr(() => resolverEntrega(p.id, 'cancelar', nota), () => setNota(''))}>Cancelar pedido</button>
            <button className="btn-secundario h-10 text-sm" disabled={pendiente || !nota.trim()} onClick={() => correr(() => resolverEntrega(p.id, 'nota', nota), () => setNota(''))}>Solo anotar</button>
          </div>
        </div>
      )}

      {error && <p className="mt-2 text-error">{error}</p>}

      {(p.eventos?.length ?? 0) > 0 && (
        <details className="mt-3">
          <summary className="cursor-pointer text-[12px] font-bold text-carbon-500">Historial ({p.eventos!.length})</summary>
          <ol className="mt-2 space-y-1 border-l-2 border-violeta/15 pl-3 text-[12px]">
            {p.eventos!.map((ev, i) => (
              <li key={i}>
                <span className="text-carbon-500">{fechaHora(ev.creado_en)} · {ROLES_EVENTO[ev.actor_rol] ?? ev.actor_rol}:</span>{' '}
                <b>{TIPOS_EVENTO[ev.tipo] ?? ev.tipo}</b>
                {typeof ev.detalle?.nota === 'string' && ev.detalle.nota && <span className="text-carbon-500"> — “{ev.detalle.nota}”</span>}
                {typeof ev.detalle?.n === 'number' && <span className="text-carbon-500"> #{ev.detalle.n}</span>}
              </li>
            ))}
          </ol>
        </details>
      )}
    </div>
  );
}
