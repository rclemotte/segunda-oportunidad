'use client';

import { Printer } from 'lucide-react';

export function Imprimir() {
  return (
    <button className="flex items-center gap-1 text-[13px] font-bold text-violeta print:hidden" onClick={() => window.print()}>
      <Printer className="h-4 w-4" /> Imprimir lista
    </button>
  );
}
