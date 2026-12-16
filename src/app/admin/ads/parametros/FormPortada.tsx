'use client';

import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { guardarSegundosPortada } from '../actions';

/** Carrusel de la portada: cada cuántos segundos pasa al siguiente anuncio. */
export function FormPortada({ segundos }: { segundos: number }) {
  const [valor, setValor] = useState(String(segundos));
  const [estado, setEstado] = useState<'' | 'guardando' | 'ok' | string>('');

  async function guardar() {
    setEstado('guardando');
    const r = await guardarSegundosPortada(Number(valor));
    setEstado(r.error ?? 'ok');
  }

  return (
    <section className="tarjeta flex flex-wrap items-end gap-3 p-5">
      <label className="min-w-[220px] flex-1">
        <span className="etiqueta-campo">Carrusel de la portada: segundos por anuncio</span>
        <input className="campo" inputMode="numeric" value={valor} onChange={(e) => setValor(e.target.value.replace(/\D/g, ''))} />
        <span className="text-[11px] text-carbon-500">Cada cuántos segundos pasa solo al siguiente. 0 = no avanza solo.</span>
      </label>
      <button type="button" onClick={guardar} disabled={estado === 'guardando'} className="btn-primario h-12">
        {estado === 'guardando' && <Loader2 className="h-4 w-4 animate-spin" />} Guardar
      </button>
      {estado === 'ok' && <p className="w-full text-sm font-semibold text-ok">Guardado.</p>}
      {estado && !['ok', 'guardando'].includes(estado) && <p className="w-full text-sm font-semibold text-error">{estado}</p>}
    </section>
  );
}
