'use client';

import { useRef } from 'react';
import { SlidersHorizontal } from 'lucide-react';

type Opcion = { valor: string; nombre: string };
type Props = {
  /** Valores actuales de la dirección */
  valores: Record<string, string>;
  /** Desplegables: clave → etiqueta + opciones */
  campos: { clave: string; etiqueta: string; opciones: Opcion[] }[];
  desde: string;
  hasta: string;
  /** Parámetros que se conservan sin mostrarse (vista, métrica, tienda elegida…) */
  ocultos: Record<string, string>;
};

/** Barra de filtros: cada cambio se aplica solo (sin botón), y todo queda en la dirección. */
export function Filtros({ valores, campos, desde, hasta, ocultos }: Props) {
  const form = useRef<HTMLFormElement>(null);
  const enviar = () => form.current?.requestSubmit();

  // La dirección queda limpia: sin campos vacíos, y si las fechas no se tocaron sigue el atajo (?periodo=30)
  function limpiar(e: React.FormEvent<HTMLFormElement>) {
    const f = e.currentTarget;
    const d = f.elements.namedItem('desde') as HTMLInputElement;
    const h = f.elements.namedItem('hasta') as HTMLInputElement;
    const p = f.elements.namedItem('periodo') as HTMLInputElement | null;
    if (p) {
      if (d.value === desde && h.value === hasta) {
        d.disabled = true;
        h.disabled = true;
      } else p.disabled = true;
    }
    Array.from(f.elements).forEach((el) => {
      const c = el as HTMLInputElement;
      if (c.name && !c.value) c.disabled = true;
    });
  }

  return (
    <form ref={form} method="get" action="/admin/analisis" onSubmit={limpiar} className="tarjeta space-y-3 p-4">
      {Object.entries(ocultos).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <p className="flex items-center gap-2 text-sm font-extrabold text-tinta">
        <SlidersHorizontal className="h-4 w-4 text-violeta" /> Filtros
        <span className="text-[12px] font-normal text-carbon-500">se combinan entre sí</span>
      </p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        <label className="text-[12px] font-semibold text-carbon-500">
          Desde
          <input type="date" name="desde" defaultValue={desde} max={hasta} onChange={enviar} className="campo mt-1 h-10 text-sm" />
        </label>
        <label className="text-[12px] font-semibold text-carbon-500">
          Hasta
          <input type="date" name="hasta" defaultValue={hasta} onChange={enviar} className="campo mt-1 h-10 text-sm" />
        </label>
        {campos.map((c) => (
          <label key={c.clave} className="text-[12px] font-semibold text-carbon-500">
            {c.etiqueta}
            <select name={c.clave} defaultValue={valores[c.clave] ?? ''} onChange={enviar} className="campo mt-1 h-10 text-sm">
              <option value="">Todos</option>
              {c.opciones.map((o) => (
                <option key={o.valor} value={o.valor}>
                  {o.nombre}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
      <noscript>
        <button type="submit" className="chip chip-activo">Aplicar</button>
      </noscript>
    </form>
  );
}
