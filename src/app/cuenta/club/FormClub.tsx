'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, MessageCircle, Sparkles } from 'lucide-react';
import { Aviso } from '@/components/ui/Aviso';
import { guardarClub } from './actions';

export function FormClub({ club: c0, whatsapp: w0 }: { club: boolean; whatsapp: boolean }) {
  const [club, setClub] = useState(c0);
  const [whatsapp, setWhatsapp] = useState(w0);
  const [error, setError] = useState('');
  const [pendiente, start] = useTransition();
  const router = useRouter();
  const guardar = (c: boolean, w: boolean) =>
    start(async () => {
      setError('');
      const r = await guardarClub({ club: c, whatsapp: w });
      if (r.error) {
        setError(r.error);
        setClub(c0);
        setWhatsapp(w0);
        return;
      }
      router.refresh();
    });

  return (
    <section className="tarjeta space-y-3 p-5">
      <label className="flex items-center justify-between gap-3">
        <span className="flex items-start gap-3">
          <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-violeta" />
          <span>
            <span className="block font-bold text-violeta">{club ? 'Sos socia o socio de Pasamanos Club' : 'Unirme a Pasamanos Club'}</span>
            <span className="block text-[12px] text-carbon-500">
              Gratis. Descuentos exclusivos en las Tiendas Club. {club ? 'Aceptaste' : 'Al unirte aceptás'} las{' '}
              <a href="/club/condiciones" className="font-bold text-violeta underline">
                condiciones del Club
              </a>
              .
            </span>
          </span>
        </span>
        <input
          type="checkbox"
          className="h-5 w-5 accent-violeta"
          checked={club}
          disabled={pendiente}
          onChange={(e) => {
            setClub(e.target.checked);
            guardar(e.target.checked, whatsapp);
          }}
        />
      </label>
      <label className="flex items-center justify-between gap-3 border-t border-carbon/5 pt-3">
        <span className="flex items-start gap-3">
          <MessageCircle className="mt-0.5 h-5 w-5 shrink-0 text-ok" />
          <span>
            <span className="block font-bold text-carbon">Acepto recibir avisos de Pasamanos por WhatsApp</span>
            <span className="block text-[12px] text-carbon-500">Por ejemplo, si dejaste prendas en tu carrito o tenés un cupón. Lo podés cambiar cuando quieras.</span>
          </span>
        </span>
        <input
          type="checkbox"
          className="h-5 w-5 accent-violeta"
          checked={whatsapp}
          disabled={pendiente}
          onChange={(e) => {
            setWhatsapp(e.target.checked);
            guardar(club, e.target.checked);
          }}
        />
      </label>
      {pendiente && <Loader2 className="h-4 w-4 animate-spin text-violeta" />}
      {error && <Aviso tipo="error">{error}</Aviso>}
    </section>
  );
}
