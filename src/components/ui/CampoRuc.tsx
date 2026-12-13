'use client';

import { useRef } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { validarRuc } from '@/lib/ruc';

/**
 * RUC en dos casillas: número y dígito verificador. Así sirve el teclado numérico del celular,
 * que no tiene guion. Si pegan "4914251-8" en la primera casilla, se separa solo.
 * `valor` y `onChange` usan el formato "4914251-8".
 */
export function CampoRuc({ valor, onChange, etiqueta = 'RUC' }: { valor: string; onChange: (ruc: string) => void; etiqueta?: string }) {
  const [base = '', dv = ''] = valor.split('-');
  const refDv = useRef<HTMLInputElement>(null);
  const completo = base.length >= 5 && dv.length === 1;
  const r = completo ? validarRuc(valor) : null;

  const cambiarBase = (texto: string) => {
    const conGuion = texto.match(/^\s*([\d.]+)\s*-\s*(\d)/);
    if (conGuion) {
      onChange(`${conGuion[1].replace(/\D/g, '').slice(0, 9)}-${conGuion[2]}`);
      return;
    }
    onChange(`${texto.replace(/\D/g, '').slice(0, 9)}-${dv}`);
  };

  return (
    <div>
      <span className="etiqueta-campo">{etiqueta}</span>
      <div className="flex items-center gap-2">
        <input
          className="campo min-w-0 flex-1"
          value={base}
          onChange={(e) => cambiarBase(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === '-' || e.key === 'Enter') {
              e.preventDefault();
              refDv.current?.focus();
            }
          }}
          inputMode="numeric"
          autoComplete="off"
          placeholder="1234567"
          aria-label="Número de RUC"
        />
        <span className="text-lg font-extrabold text-carbon-500">-</span>
        <input
          ref={refDv}
          className="campo w-14 text-center"
          value={dv}
          onChange={(e) => onChange(`${base}-${e.target.value.replace(/\D/g, '').slice(-1)}`)}
          inputMode="numeric"
          autoComplete="off"
          onFocus={(e) => e.target.select()}
          placeholder="8"
          aria-label="Dígito verificador"
        />
      </div>
      {r && !r.ok && <span className="mt-1 block text-[12px] font-semibold text-error">{r.error}</span>}
      {r?.ok && (
        <span className="mt-1 flex items-center gap-1 text-[12px] font-semibold text-ok">
          <CheckCircle2 className="h-3.5 w-3.5" /> RUC válido
        </span>
      )}
      {!completo && <span className="mt-1 block text-[11px] text-carbon-500">El número y, en la casilla chica, el dígito que va después del guion.</span>}
    </div>
  );
}
