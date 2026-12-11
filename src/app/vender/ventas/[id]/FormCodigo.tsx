'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { validarCodigo } from '../actions';

export function FormCodigo({ pedidoId }: { pedidoId: string }) {
  const router = useRouter();
  const [codigo, setCodigo] = useState('');
  const [error, setError] = useState('');
  const [pendiente, start] = useTransition();
  return (
    <div className="mt-3">
      <div className="flex gap-2">
        <input
          className="campo h-12 flex-1 text-center font-mono text-xl tracking-[0.3em]"
          inputMode="numeric"
          maxLength={6}
          placeholder="000000"
          value={codigo}
          onChange={(e) => setCodigo(e.target.value.replace(/\D/g, '').slice(0, 6))}
        />
        <button
          className="btn-primario h-12 px-5"
          disabled={pendiente || codigo.length !== 6}
          onClick={() => {
            setError('');
            start(async () => {
              const r = await validarCodigo(pedidoId, codigo);
              if (r.error) setError(r.error);
              else setCodigo('');
              router.refresh();
            });
          }}
        >
          {pendiente ? '…' : 'Confirmar'}
        </button>
      </div>
      {error && <p className="mt-2 text-sm text-error">{error}</p>}
    </div>
  );
}
