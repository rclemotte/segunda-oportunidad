'use client';

import { CheckCircle2 } from 'lucide-react';
import { validarRucOCedula } from '@/lib/ruc';

/**
 * "RUC o cédula" en un solo campo de texto (el teclado de texto tiene guion; el numérico del iPhone no).
 * Con guion se controla el dígito verificador del RUC (si no coincide, avisa pero deja seguir); sin guion se toma como cédula.
 */
export function CampoRuc({ valor, onChange, etiqueta = 'RUC o cédula' }: { valor: string; onChange: (v: string) => void; etiqueta?: string }) {
  const escrito = valor.trim().length > 0;
  // Mientras escribe el número no molestamos: avisamos recién cuando hay guion o algo raro
  const r = escrito ? validarRucOCedula(valor) : null;
  const mostrarError = r && !r.ok && (/-/.test(valor) || /[^\d\s.-]/.test(valor));

  return (
    <label className="block">
      <span className="etiqueta-campo">{etiqueta}</span>
      <input
        className="campo"
        value={valor}
        onChange={(e) => onChange(e.target.value.replace(/[^\d\s.-]/g, '').slice(0, 14))}
        inputMode="text"
        autoComplete="off"
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        placeholder="1234567-8 o 1234567"
      />
      {mostrarError && <span className="mt-1 block text-[12px] font-semibold text-error">{r.error}</span>}
      {r?.ok && r.aviso && <span className="mt-1 block text-[12px] font-semibold text-alerta">{r.aviso}</span>}
      {r?.ok && !r.aviso && (
        <span className="mt-1 flex items-center gap-1 text-[12px] font-semibold text-ok">
          <CheckCircle2 className="h-3.5 w-3.5" /> {r.tipo === 'ruc' ? 'RUC válido' : 'Cédula'}
        </span>
      )}
      {!escrito && <span className="mt-1 block text-[11px] text-carbon-500">Si tenés RUC, con el guion y el último dígito. Si no, tu cédula.</span>}
    </label>
  );
}
