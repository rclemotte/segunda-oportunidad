'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Clock, Shirt, Sparkles } from 'lucide-react';
import type { Prenda } from '@/lib/tipos';
import { CarruselPrendas, PRENDAS_POR_FILA } from '@/components/CarruselPrendas';
import { Vacio } from '@/components/ui/Vacio';
import { TituloSeccion } from './Seccion';

const FILTROS = [
  { valor: '', nombre: 'Todo' },
  { valor: 'nuevo', nombre: 'Nuevo' },
  { valor: 'outlet', nombre: 'Outlet' },
  { valor: 'liquidacion', nombre: 'Liquidación' },
  { valor: 'segunda_mano', nombre: 'Segunda mano' },
];

/**
 * Filtros rápidos + "Recién publicados" + "Más recientes" (rediseño 2.0).
 * Los filtros cambian los productos al instante, sin recargar la página.
 * "Más recientes" sigue donde termina "Recién publicados", sin repetir.
 * Los patrocinados (Pasamanos Ads) solo van intercalados en "Todo".
 */
export function ProductosRecientes({ prendas, conAnuncios }: { prendas: Prenda[]; conAnuncios: Prenda[] }) {
  const [origen, setOrigen] = useState('');
  const lista = origen ? prendas.filter((p) => (p.origen || 'segunda_mano') === origen) : conAnuncios;
  const primeras = lista.slice(0, PRENDAS_POR_FILA);
  const siguientes = lista.slice(PRENDAS_POR_FILA, PRENDAS_POR_FILA * 2);
  const verTodo = origen ? `/buscar?origen=${origen}` : '/buscar?todo=1';

  return (
    <>
      {/* En el celular entran los 5 juntos en una línea, sin deslizar (pedido de Ángel) */}
      <div role="group" aria-label="Filtrar productos" className="flex gap-1 md:gap-2">
        {FILTROS.map((f) => (
          <button
            key={f.valor}
            type="button"
            aria-pressed={origen === f.valor}
            onClick={() => setOrigen(f.valor)}
            className={`chip h-8 min-w-0 flex-auto justify-center whitespace-nowrap px-1.5 text-[11.5px] min-[380px]:px-2 min-[380px]:text-[12.5px] md:h-9 md:flex-none md:px-4 md:text-sm ${origen === f.valor ? 'chip-activo' : ''}`}
          >
            {f.nombre}
          </button>
        ))}
      </div>

      <section>
        <TituloSeccion icono={Clock} titulo="Recién publicados" href={verTodo} />
        {primeras.length ? (
          <CarruselPrendas prendas={primeras} href={verTodo} />
        ) : origen ? (
          <p className="tarjeta p-5 text-center text-sm text-carbon-500">Todavía no hay publicaciones de este tipo. Probá con otro filtro.</p>
        ) : (
          <Vacio
            icono={Shirt}
            titulo="Todavía no hay prendas publicadas"
            texto="Sé la primera persona en publicar: ropa nueva, de outlet o que ya no usás."
            accion={{ href: '/vender/publicar', label: 'Publicar una prenda' }}
          />
        )}
      </section>

      {siguientes.length > 0 && (
        <section>
          <TituloSeccion icono={Sparkles} titulo="Más recientes" href={verTodo} />
          <CarruselPrendas prendas={siguientes} href={verTodo} />
          <Link href={verTodo} className="btn-secundario mt-3 h-11 w-full">
            Ver todos los productos <ArrowRight className="h-4 w-4" />
          </Link>
        </section>
      )}
    </>
  );
}
