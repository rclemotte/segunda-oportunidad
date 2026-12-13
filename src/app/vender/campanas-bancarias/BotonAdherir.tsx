'use client';

import { useState, useTransition } from 'react';
import { adherirCampana } from './actions';

export function BotonAdherir({ promo, adherida, puede }: { promo: string; adherida: boolean; puede: boolean }) {
  const [acepto, setAcepto] = useState(false);
  const [error, setError] = useState('');
  const [pend, iniciar] = useTransition();
  const enviar = (adherir: boolean) =>
    iniciar(async () => {
      const f = new FormData();
      f.set('promo', promo);
      f.set('adherir', adherir ? '1' : '0');
      const r = await adherirCampana(f);
      setError(r.error ?? '');
    });
  if (adherida)
    return (
      <div className="space-y-1">
        <button type="button" onClick={() => enviar(false)} disabled={pend} className="btn-secundario w-full">Retirarme de la campaña</button>
        {error && <p className="text-[12px] font-bold text-error">{error}</p>}
      </div>
    );
  return (
    <div className="space-y-2">
      <label className="flex items-start gap-2 text-[13px]">
        <input type="checkbox" checked={acepto} onChange={(e) => setAcepto(e.target.checked)} disabled={!puede} className="mt-0.5 h-4 w-4 accent-violeta" />
        Leí las condiciones y acepto la parte del beneficio que paga mi tienda.
      </label>
      <button type="button" onClick={() => enviar(true)} disabled={!acepto || pend || !puede} className="btn-primario w-full">
        {pend ? 'Guardando…' : 'Sumar mi tienda'}
      </button>
      {error && <p className="text-[12px] font-bold text-error">{error}</p>}
    </div>
  );
}
