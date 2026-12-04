'use client';

import { Printer } from 'lucide-react';

export function BotonImprimir() {
  return (
    <button type="button" className="btn-secundario h-11 px-4" onClick={() => window.print()}>
      <Printer className="h-4 w-4" /> Imprimir
    </button>
  );
}
