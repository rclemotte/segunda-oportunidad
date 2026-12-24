'use client';

import { useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { X } from 'lucide-react';

export type Respuesta = Promise<{ error?: string }>;

/** Llama una acción del servidor y actualiza la pantalla; guarda el error o el mensaje de listo. */
export function useAccion() {
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');
  const [pendiente, start] = useTransition();
  const router = useRouter();
  const correr = (f: () => Respuesta, okTexto = '', alTerminar?: () => void) =>
    start(async () => {
      setError('');
      setOk('');
      const r = await f();
      if (r.error) return setError(r.error);
      setOk(okTexto);
      alTerminar?.();
      router.refresh();
    });
  return { error, ok, pendiente, correr };
}

/** Hoja que sube desde abajo en el celular (centrada en pantallas grandes), por encima de la barra inferior. */
export function Hoja({ titulo, onCerrar, children }: { titulo: string; onCerrar: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => e.key === 'Escape' && onCerrar();
    document.addEventListener('keydown', tecla);
    return () => document.removeEventListener('keydown', tecla);
  });
  useEffect(() => {
    const antes = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = antes;
    };
  }, []);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-carbon/40 sm:items-center" role="dialog" aria-modal="true" aria-label={titulo} onClick={onCerrar}>
      <div
        className="max-h-[85dvh] w-full max-w-md overflow-y-auto overscroll-contain rounded-t-[28px] bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:rounded-[28px]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-start justify-between gap-3">
          <h2 className="min-w-0 break-words pt-1.5 text-lg font-extrabold leading-snug text-tinta">{titulo}</h2>
          <button type="button" autoFocus onClick={onCerrar} aria-label="Cerrar" className="-mr-2 -mt-1 grid h-11 w-11 shrink-0 place-items-center rounded-full text-violeta hover:bg-violeta-50">
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

/** Interruptor estilo iOS con su texto; toda la fila se puede tocar. */
export function Interruptor({ titulo, texto, valor, onCambio }: { titulo: string; texto?: string; valor: boolean; onCambio: (v: boolean) => void }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3">
      <span className="min-w-0">
        <span className="block text-[14px] font-bold text-carbon">{titulo}</span>
        {texto && <span className="block text-[12.5px] leading-snug text-carbon-500">{texto}</span>}
      </span>
      <input type="checkbox" role="switch" className="peer sr-only" checked={valor} onChange={(e) => onCambio(e.target.checked)} />
      <span
        aria-hidden
        className="relative h-[31px] w-[51px] shrink-0 rounded-full bg-carbon/20 transition after:absolute after:left-0.5 after:top-0.5 after:h-[27px] after:w-[27px] after:rounded-full after:bg-white after:shadow after:transition peer-checked:bg-violeta peer-checked:after:translate-x-5 peer-focus-visible:ring-4 peer-focus-visible:ring-violeta/20"
      />
    </label>
  );
}

/** Campo de porcentaje (hasta dos cifras) */
export function CampoPct({ etiqueta, valor, onCambio }: { etiqueta: string; valor: string; onCambio: (v: string) => void }) {
  return (
    <label className="block min-w-0">
      <span className="etiqueta-campo">{etiqueta}</span>
      <span className="relative block">
        <input className="campo !pl-3.5 !pr-8" inputMode="numeric" value={valor} onChange={(e) => onCambio(e.target.value.replace(/\D/g, '').slice(0, 2))} placeholder="0" />
        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-carbon-500">%</span>
      </span>
    </label>
  );
}

/** Dos o más opciones en una sola barra, estilo iOS */
export function Segmentos<T extends string>({ opciones, valor, onCambio, etiqueta }: { opciones: { id: T; nombre: string }[]; valor: T; onCambio: (v: T) => void; etiqueta: string }) {
  return (
    <div role="group" aria-label={etiqueta} className="flex gap-1 rounded-2xl bg-lila p-1">
      {opciones.map((o) => (
        <button
          key={o.id}
          type="button"
          aria-pressed={valor === o.id}
          onClick={() => onCambio(o.id)}
          className={`min-h-11 min-w-0 flex-1 rounded-xl px-2 text-[13.5px] font-bold leading-tight transition ${valor === o.id ? 'bg-white text-violeta shadow-tarjeta' : 'text-violeta-700/80'}`}
        >
          {o.nombre}
        </button>
      ))}
    </div>
  );
}
