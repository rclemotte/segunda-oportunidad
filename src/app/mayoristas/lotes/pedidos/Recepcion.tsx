'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { Aviso } from '@/components/ui/Aviso';
import { confirmarRecepcionLote } from '../actions';

export function Recepcion({ pedidoId, entregado }: { pedidoId: string; entregado: boolean }) {
  const router = useRouter();
  const [reclamo, setReclamo] = useState(false);
  const [nota, setNota] = useState('');
  const [error, setError] = useState('');
  const [p, start] = useTransition();
  const enviar = (conforme: boolean) => start(async () => {
    setError('');
    const r = await confirmarRecepcionLote(pedidoId, conforme, nota);
    if (r.error) return setError(r.error);
    router.refresh();
  });
  return (
    <div className="space-y-2 rounded-2xl bg-fondo p-3">
      <p>{entregado ? 'Revisá el pedido contra la lista de "Qué incluye" y contanos cómo llegó.' : '¿Ya te llegó? Confirmalo cuando lo tengas.'}</p>
      {reclamo ? (
        <>
          <textarea className="campo min-h-[80px]" maxLength={500} placeholder="Qué falta o qué llegó mal (cantidades, talles, fallas…)" value={nota} onChange={(e) => setNota(e.target.value)} />
          <div className="flex flex-wrap gap-2">
            <button className="btn-primario h-10 px-4 text-sm" disabled={p} onClick={() => enviar(false)}>{p && <Loader2 className="h-4 w-4 animate-spin" />} Enviar reclamo</button>
            <button className="btn-secundario h-10 px-4 text-sm" onClick={() => setReclamo(false)}>Volver</button>
          </div>
        </>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button className="btn-lima h-10 px-4 text-sm" disabled={p} onClick={() => enviar(true)}>{p && <Loader2 className="h-4 w-4 animate-spin" />} Lo recibí bien</button>
          <button className="btn-secundario h-10 px-4 text-sm" onClick={() => setReclamo(true)}>Tengo un problema</button>
        </div>
      )}
      {error && <Aviso tipo="error">{error}</Aviso>}
    </div>
  );
}
