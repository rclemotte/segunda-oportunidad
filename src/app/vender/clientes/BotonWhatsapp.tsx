'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check, MessageCircle } from 'lucide-react';
import type { MotivoContacto } from '@/lib/clientes';
import { registrarContacto } from './actions';

/** Abre WhatsApp con el mensaje escrito y anota que se le escribió */
export function BotonWhatsapp({ href, clienteId, motivo, texto = 'Saludar', hecho = false }: { href: string; clienteId: string; motivo: MotivoContacto; texto?: string; hecho?: boolean }) {
  const router = useRouter();
  const [enviado, setEnviado] = useState(hecho);
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className={`btn h-10 shrink-0 px-3 text-[13px] ${enviado ? 'bg-ok-bg text-ok' : 'bg-violeta text-white hover:bg-violeta-700'}`}
      onClick={() => {
        if (enviado) return;
        setEnviado(true);
        registrarContacto(clienteId, motivo).then(() => router.refresh());
      }}
    >
      {enviado ? <Check className="h-4 w-4" aria-hidden /> : <MessageCircle className="h-4 w-4" aria-hidden />} {enviado ? 'Escrito' : texto}
    </a>
  );
}
