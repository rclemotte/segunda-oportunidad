'use client';

import { Search } from 'lucide-react';

/** Opciones en pastillas, de a una */
export function Chips({ etiqueta, opciones, valor, elegir }: { etiqueta: string; opciones: readonly { v: string; label: string }[]; valor: string; elegir: (v: string) => void }) {
  return (
    <div className="mt-2.5 flex flex-wrap gap-1.5" role="group" aria-label={etiqueta}>
      {opciones.map((o) => (
        <button key={o.v} type="button" aria-pressed={valor === o.v} className={`chip h-10 px-3.5 text-[13px] ${valor === o.v ? 'chip-activo' : ''}`} onClick={() => elegir(o.v)}>{o.label}</button>
      ))}
    </div>
  );
}

export function Buscador({ valor, cambiar, texto, enter }: { valor: string; cambiar: (v: string) => void; texto: string; enter?: () => void }) {
  return (
    <label className="relative block">
      <Search className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-carbon-500" aria-hidden />
      <input className="campo pl-10 text-[16px]" value={valor} onChange={(e) => cambiar(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); enter?.(); } }} placeholder={texto} aria-label={texto} />
    </label>
  );
}
