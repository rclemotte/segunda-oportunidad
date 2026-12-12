'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, MessageCircle, Send } from 'lucide-react';
import { crearClienteNavegador } from '@/lib/supabase/client';
import { fechaHora } from '@/lib/format';

export type Mensaje = { id: number; rol: string; texto: string; creado_en: string };

const NOMBRE: Record<string, string> = { comprador: 'Comprador', vendedor: 'Vendedor', pasamanos: 'Pasamanos' };

/**
 * Chat del pedido (0042): comprador, vendedor y Pasamanos. Se abre con el pago aprobado y se cierra
 * 15 días después de la entrega. Pasamanos lo puede leer.
 */
export function ChatPedido({
  pedidoId,
  yo,
  inicial,
  abierto,
  plegado = false,
  titulo = 'Chat del pedido',
}: {
  pedidoId: string;
  yo: 'comprador' | 'vendedor' | 'pasamanos';
  inicial: Mensaje[];
  abierto: boolean;
  plegado?: boolean;
  titulo?: string;
}) {
  const [mensajes, setMensajes] = useState<Mensaje[]>(inicial);
  const [texto, setTexto] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  const [visible, setVisible] = useState(!plegado);
  const fin = useRef<HTMLDivElement>(null);

  const cargar = useCallback(async () => {
    const { data } = await crearClienteNavegador()
      .from('pedido_mensajes')
      .select('id, rol, texto, creado_en')
      .eq('pedido_id', pedidoId)
      .order('creado_en');
    if (data) setMensajes(data as Mensaje[]);
  }, [pedidoId]);

  useEffect(() => {
    if (!visible) return;
    const t = setInterval(cargar, 15000);
    return () => clearInterval(t);
  }, [visible, cargar]);

  useEffect(() => {
    if (visible) fin.current?.scrollIntoView({ block: 'nearest' });
  }, [mensajes.length, visible]);

  async function enviar() {
    if (!texto.trim()) return;
    setEnviando(true);
    setError('');
    const { error: e } = await crearClienteNavegador().rpc('chat_enviar', { p_pedido: pedidoId, p_texto: texto });
    if (e) setError(e.message);
    else {
      setTexto('');
      await cargar();
    }
    setEnviando(false);
  }

  if (!visible)
    return (
      <button type="button" onClick={() => { setVisible(true); cargar(); }} className="chip gap-1">
        <MessageCircle className="h-4 w-4" /> {titulo} {mensajes.length > 0 && `(${mensajes.length})`}
      </button>
    );

  return (
    <div className="rounded-2xl border border-violeta-100 bg-white p-3 text-sm">
      <p className="mb-2 flex items-center gap-2 font-extrabold text-violeta">
        <MessageCircle className="h-4 w-4" /> {titulo}
      </p>
      <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
        {!mensajes.length && (
          <p className="text-carbon-500">
            {abierto ? 'Todavía no hay mensajes. Usalo para acordar horario o punto de encuentro.' : 'El chat se abre cuando Pasamanos aprueba el pago.'}
          </p>
        )}
        {mensajes.map((m) => {
          const mio = m.rol === yo;
          return (
            <div key={m.id} className={`flex ${mio ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[85%] rounded-2xl px-3 py-2 ${mio ? 'bg-violeta text-white' : m.rol === 'pasamanos' ? 'bg-lima/60 text-violeta' : 'bg-lavanda text-carbon'}`}>
                {!mio && <p className="text-[11px] font-bold opacity-80">{NOMBRE[m.rol] ?? m.rol}</p>}
                <p className="whitespace-pre-wrap break-words">{m.texto}</p>
                <p className={`mt-0.5 text-right text-[10px] ${mio ? 'text-white/70' : 'text-carbon-500'}`}>{fechaHora(m.creado_en)}</p>
              </div>
            </div>
          );
        })}
        <div ref={fin} />
      </div>
      {abierto ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            enviar();
          }}
          className="mt-2 flex gap-2"
        >
          <input value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={1000} className="campo h-11 min-w-0 flex-1" placeholder="Escribí un mensaje" />
          <button className="btn-primario h-11 w-11 shrink-0 p-0" disabled={enviando || !texto.trim()} aria-label="Enviar">
            {enviando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          </button>
        </form>
      ) : (
        mensajes.length > 0 && <p className="mt-2 text-[12px] text-carbon-500">El chat está cerrado.</p>
      )}
      {error && <p className="mt-1 text-error">{error}</p>}
      <p className="mt-2 text-[11px] text-carbon-500">Pasamanos puede leer este chat para ayudarte si hay un problema.</p>
    </div>
  );
}
