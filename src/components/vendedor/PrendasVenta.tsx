'use client';

import { useEffect, useState } from 'react';
import { LayoutGrid, List } from 'lucide-react';
import { textoTalle } from '@/lib/catalogo';
import { urlFoto } from '@/lib/storage';
import { VisorFotos } from '@/components/ui/VisorFotos';

export type PrendaVenta = { id: string; titulo: string; talle: string; fotos: string[] };

type Vista = 'lista' | 'grande';
const CLAVE = 'pasamanos:vista-prendas-venta';
const VISTAS = [
  { id: 'lista', nombre: 'Ver en lista', Icono: List },
  { id: 'grande', nombre: 'Ver con fotos grandes', Icono: LayoutGrid },
] as const;

/** Prendas de una venta: en lista o con fotos grandes (se recuerda en el celular) y, al tocar una, sus fotos a pantalla completa. */
export function PrendasVenta({ prendas }: { prendas: PrendaVenta[] }) {
  const [vista, setVista] = useState<Vista>('lista');
  const [abierta, setAbierta] = useState<PrendaVenta | null>(null);

  useEffect(() => {
    try {
      if (localStorage.getItem(CLAVE) === 'grande') setVista('grande');
    } catch {
      // Sin localStorage (navegación privada): queda en lista
    }
  }, []);

  function cambiar(v: Vista) {
    setVista(v);
    try {
      localStorage.setItem(CLAVE, v);
    } catch {
      // No se recuerda, pero la vista cambia igual
    }
  }

  const grande = vista === 'grande';

  return (
    <>
      <div className="mb-2 flex items-center justify-between gap-3">
        <p className="text-[12px] text-carbon-500">Tocá una prenda para verla en grande</p>
        <div className="flex shrink-0 gap-1 rounded-xl bg-fondo p-1" role="group" aria-label="Cómo ver las prendas">
          {VISTAS.map(({ id, nombre, Icono }) => (
            <button
              key={id}
              type="button"
              onClick={() => cambiar(id)}
              aria-label={nombre}
              aria-pressed={vista === id}
              className={`grid h-9 w-10 place-items-center rounded-lg ${vista === id ? 'bg-white text-violeta shadow-tarjeta' : 'text-carbon-500'}`}
            >
              <Icono className="h-[18px] w-[18px]" />
            </button>
          ))}
        </div>
      </div>
      <ul className={grande ? 'grid grid-cols-2 gap-3 sm:grid-cols-3' : 'space-y-2'}>
        {prendas.map((p) => (
          <li key={p.id}>
            <button
              type="button"
              onClick={() => setAbierta(p)}
              aria-label={`Ver en grande: ${p.titulo}, ${textoTalle(p.talle)}`}
              className={`w-full rounded-xl bg-fondo text-left text-sm ${grande ? 'flex h-full flex-col overflow-hidden' : 'flex items-center gap-3 p-1.5 pr-3'}`}
            >
              <img src={urlFoto(p.fotos[0])} alt="" className={grande ? 'aspect-[4/5] w-full object-cover' : 'h-14 w-12 shrink-0 rounded-lg object-cover'} />
              <span className={`block min-w-0 ${grande ? 'p-2.5' : ''}`}>
                <span className="block font-semibold leading-tight">{p.titulo}</span>
                <span className="text-[12px] text-carbon-500">{textoTalle(p.talle)}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {abierta && (
        <VisorFotos
          fotos={abierta.fotos}
          titulo={abierta.titulo}
          detalle={<p className="truncate">{abierta.titulo} · {textoTalle(abierta.talle)}</p>}
          onCerrar={() => setAbierta(null)}
        />
      )}
    </>
  );
}
