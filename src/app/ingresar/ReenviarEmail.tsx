'use client';

import { useState, useTransition } from 'react';
import { Loader2, Mail } from 'lucide-react';
import { Aviso } from '@/components/ui/Aviso';
import { reenviarConfirmacion } from './actions';

/** Para quien no recibió el email de "Activá tu cuenta" o abrió un link vencido */
export function ReenviarEmail({ email }: { email: string }) {
  const [pendiente, start] = useTransition();
  const [r, setR] = useState<{ error?: string } | null>(null);
  if (r && !r.error) return <Aviso tipo="ok">Te mandamos otro email a {email}. Revisá también la carpeta de spam.</Aviso>;
  return (
    <div className="space-y-2">
      <button type="button" className="btn-secundario w-full" disabled={pendiente} onClick={() => start(async () => setR(await reenviarConfirmacion(email)))}>
        {pendiente ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />} Mandarme el email de nuevo
      </button>
      {r?.error && <p className="text-[13px] font-semibold text-error">{r.error}</p>}
    </div>
  );
}
