'use client';

import { parseGs } from '@/lib/format';

/** Campo de guaraníes: muestra 150.000 y devuelve 150000 */
export function CampoGs({ valor, cambiar, className = 'campo', ...resto }: { valor: number; cambiar: (n: number) => void } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  return (
    <input
      {...resto}
      className={className}
      inputMode="numeric"
      value={valor ? valor.toLocaleString('es-PY').replace(/,/g, '.') : ''}
      onChange={(e) => cambiar(parseGs(e.target.value))}
      placeholder={resto.placeholder ?? '0'}
    />
  );
}
