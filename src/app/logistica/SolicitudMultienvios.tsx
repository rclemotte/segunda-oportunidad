'use client';

import { useState } from 'react';
import { Check, ClipboardCopy, Copy, Truck } from 'lucide-react';
import { linkWhatsapp } from '@/lib/whatsapp';
import { type CampoSolicitud, faltantes, textoSolicitud } from './solicitud';

/**
 * Solicitud lista para la transportadora: los campos de su formulario, en el mismo orden,
 * cada uno con su botón de copiar, más "Copiar todo" y el envío por WhatsApp.
 */
export function SolicitudMultienvios({
  titulo,
  campos,
  whatsapp,
  corte,
  boton,
}: {
  titulo: string;
  campos: CampoSolicitud[];
  /** Línea de WhatsApp de la transportadora (retiros o entregas) */
  whatsapp: string;
  corte: string;
  boton: string;
}) {
  const [copiado, setCopiado] = useState<string | null>(null);
  const falta = faltantes(campos);
  const texto = textoSolicitud(`Hola! Somos Pasamanos (pasamanos.com.py). ${titulo}.`, campos);
  const wa = linkWhatsapp(whatsapp, texto);

  async function copiar(clave: string, valor: string) {
    try {
      await navigator.clipboard.writeText(valor);
      setCopiado(clave);
      setTimeout(() => setCopiado((c) => (c === clave ? null : c)), 1500);
    } catch {
      /* el navegador no deja copiar: el texto queda a la vista */
    }
  }

  return (
    <div className="rounded-2xl border-2 border-violeta/20 bg-lila/30 p-3">
      <p className="flex items-center gap-1.5 text-sm font-extrabold text-violeta">
        <Truck className="h-4 w-4" /> {titulo}
      </p>
      <p className="text-[12px] text-carbon-500">Los mismos datos que pide el formulario de la transportadora. {corte}</p>
      <dl className="mt-2 divide-y divide-carbon/10 text-sm">
        {campos.map((c) => (
          <div key={c.etiqueta} className="flex items-start gap-2 py-1.5">
            <div className="min-w-0 flex-1">
              <dt className="text-[11px] font-bold uppercase text-carbon-500">
                {c.etiqueta}
                {!c.obligatorio && <span className="font-normal normal-case"> (opcional)</span>}
              </dt>
              <dd className={`break-words ${c.valor ? 'text-carbon' : c.obligatorio && !c.pendiente ? 'font-bold text-error' : 'text-carbon-300'}`}>
                {c.valor ? (
                  /^https?:\/\//.test(c.valor) ? (
                    <a href={c.valor} target="_blank" rel="noreferrer" className="font-bold text-violeta underline">
                      Ver en el mapa
                    </a>
                  ) : (
                    c.valor
                  )
                ) : c.pendiente ? (
                  <span className="text-[12px] font-normal italic text-carbon-500">{c.pendiente}</span>
                ) : c.obligatorio ? (
                  'Falta'
                ) : (
                  '—'
                )}
              </dd>
            </div>
            {c.valor && (
              <button
                type="button"
                onClick={() => copiar(c.etiqueta, c.valor)}
                className="mt-1 rounded-lg p-1.5 text-violeta hover:bg-violeta/10"
                aria-label={`Copiar ${c.etiqueta}`}
              >
                {copiado === c.etiqueta ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              </button>
            )}
          </div>
        ))}
      </dl>
      {falta.length > 0 && (
        <p className="mt-2 rounded-xl bg-error-bg px-3 py-2 text-[12px] font-bold text-error">
          Falta: {falta.join(', ')}. Pedíselo por WhatsApp antes de mandar la solicitud.
        </p>
      )}
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" onClick={() => copiar('__todo', texto)} className="btn-secundario h-10 px-3 text-sm">
          {copiado === '__todo' ? <Check className="h-4 w-4" /> : <ClipboardCopy className="h-4 w-4" />} Copiar todo
        </button>
        {wa && (
          <a href={wa} target="_blank" rel="noreferrer" className="btn-primario h-10 px-3 text-sm">
            <Truck className="h-4 w-4" /> {boton}
          </a>
        )}
      </div>
    </div>
  );
}
