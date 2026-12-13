'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { AlertTriangle, CheckCircle2, KeyRound, PackageCheck, PackageSearch, PackageX } from 'lucide-react';
import { fechaHora } from '@/lib/format';
import type { Entrega } from '@/lib/entregas';
import { responderEntrega } from '../actions';

type Props = {
  pedidoId: string;
  estadoPedido: string;
  codigo: string | null;
  entrega: Pick<Entrega, 'estado' | 'informada_en' | 'entregado_declarado_en' | 'respuesta' | 'revision_hasta'> | null;
};

const ESPERANDO = ['coordinar_vendedor', 'coordinar_comprador', 'generar_envio', 'en_camino', 'preparar_envio'];

export function EntregaComprador({ pedidoId, estadoPedido, codigo, entrega }: Props) {
  const router = useRouter();
  const [pendiente, start] = useTransition();
  const [error, setError] = useState('');
  const [nota, setNota] = useState('');
  const [pidiendoNota, setPidiendoNota] = useState<null | 'no_recibido' | 'problema'>(null);

  if (!ESPERANDO.includes(estadoPedido)) return null;
  const e = entrega;

  function responder(r: 'recibido' | 'revisar' | 'no_recibido' | 'problema') {
    if (r === 'recibido' && !confirm('¿Recibiste todo bien? Al confirmar se cierra la compra y se le paga al vendedor.')) return;
    setError('');
    start(async () => {
      const res = await responderEntrega(pedidoId, r, nota);
      if (res.error) setError(res.error);
      else {
        setPidiendoNota(null);
        setNota('');
      }
      router.refresh();
    });
  }

  if (e?.estado === 'reclamo') {
    return (
      <div className="mt-3 flex gap-2 rounded-2xl bg-error/10 p-3 text-sm text-error">
        <AlertTriangle className="h-5 w-5 shrink-0" />
        <p><b>Recibimos tu aviso.</b> El pago al vendedor queda frenado y el equipo de Pasamanos te va a contactar.</p>
      </div>
    );
  }

  const enRevision = e?.estado === 'revision';
  const informada = !!e?.informada_en && !enRevision;

  return (
    <div className={`mt-3 rounded-2xl p-3 text-sm ${informada ? 'bg-lila/40 ring-2 ring-lila' : 'bg-lavanda/50'}`}>
      {codigo && !enRevision && (
        <div className="mb-3 flex items-center gap-3 rounded-xl bg-white p-3">
          <KeyRound className="h-5 w-5 shrink-0 text-violeta" />
          <div className="flex-1">
            <p className="text-[12px] font-bold uppercase text-carbon-500">Tu código de entrega</p>
            <p className="font-mono text-2xl font-extrabold tracking-[0.25em] text-violeta">{codigo.slice(0, 3)} {codigo.slice(3)}</p>
            <p className="text-[12px] text-carbon-500">Dáselo a quien te entrega solo cuando tengas el paquete en la mano.</p>
          </div>
        </div>
      )}

      {enRevision ? (
        <>
          <p className="font-bold text-violeta">Estás revisando tu pedido</p>
          <p className="text-carbon-500">
            Si algo no está bien, avisanos antes de las <b>{fechaHora(e!.revision_hasta)}</b>. Después se cierra la compra.
          </p>
        </>
      ) : informada ? (
        <>
          <p className="font-bold text-violeta">El vendedor informó que te entregó este pedido</p>
          <p className="text-carbon-500">
            {e?.entregado_declarado_en ? `Entrega: ${fechaHora(e.entregado_declarado_en)} · ` : ''}¿Lo recibiste? Contanos para cerrar la compra.
          </p>
        </>
      ) : (
        <p className="font-bold text-violeta">¿Ya recibiste este pedido?</p>
      )}

      {pidiendoNota ? (
        <div className="mt-3 space-y-2">
          <textarea
            className="campo min-h-[80px] w-full p-3"
            placeholder={pidiendoNota === 'problema' ? 'Contanos qué pasó (falta una prenda, vino otra, está dañada…)' : 'Opcional: algún detalle que nos ayude'}
            value={nota}
            onChange={(ev) => setNota(ev.target.value)}
          />
          <div className="flex gap-2">
            <button className="btn-secundario h-10 flex-1 text-sm" onClick={() => setPidiendoNota(null)} disabled={pendiente}>Volver</button>
            <button
              className="btn-primario h-10 flex-1 text-sm"
              disabled={pendiente || (pidiendoNota === 'problema' && !nota.trim())}
              onClick={() => responder(pidiendoNota)}
            >
              {pendiente ? '…' : 'Enviar aviso'}
            </button>
          </div>
        </div>
      ) : enRevision ? (
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <button className="btn-acento h-11 text-sm" disabled={pendiente} onClick={() => responder('recibido')}>
            <CheckCircle2 className="h-4 w-4" /> Está todo bien
          </button>
          <button className="btn-secundario h-11 text-sm" disabled={pendiente} onClick={() => setPidiendoNota('problema')}>
            <AlertTriangle className="h-4 w-4" /> Tengo un problema
          </button>
        </div>
      ) : (
        <div className="mt-3 grid gap-2 sm:grid-cols-3">
          <button className="btn-acento h-11 text-sm" disabled={pendiente} onClick={() => responder('recibido')}>
            <PackageCheck className="h-4 w-4" /> Recibí todo bien
          </button>
          <button className="btn-secundario h-11 text-sm" disabled={pendiente} onClick={() => responder('revisar')}>
            <PackageSearch className="h-4 w-4" /> Recibí, lo reviso
          </button>
          <button className="btn-secundario h-11 text-sm" disabled={pendiente} onClick={() => setPidiendoNota('no_recibido')}>
            <PackageX className="h-4 w-4" /> Todavía no recibí
          </button>
        </div>
      )}
      {error && <p className="mt-2 text-error">{error}</p>}
    </div>
  );
}
