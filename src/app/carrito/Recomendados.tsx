'use client';

import Link from 'next/link';
import { Plus, Sparkles } from 'lucide-react';
import { useTienda } from '@/components/TiendaProvider';
import { gs } from '@/lib/format';
import { urlFoto } from '@/lib/storage';
import { NOMBRE_TIENDA_OCULTO, textoTalle } from '@/lib/catalogo';
import { ordenarRecomendadas, type Preferencias, type Recomendada } from '@/lib/useRecomendaciones';

/** "Sumá de esta tienda" debajo de cada grupo del carrito (spec §12) */
export function Recomendados({
  vendedorId,
  alias,
  prendas,
  prefs,
  falta,
  meta,
  tallesCarrito,
}: {
  vendedorId: string;
  alias: string;
  prendas: Recomendada[];
  prefs: Preferencias;
  /** Lo que falta para la próxima meta de la tienda (0 si no hay) */
  falta: number;
  /** Qué se desbloquea al llegar, para la etiqueta: "el mínimo", "10% OFF"… */
  meta: string;
  tallesCarrito: string[];
}) {
  const { agregar, enCarrito } = useTienda();
  const lista = ordenarRecomendadas(
    prendas.filter((p) => p.vendedor_id === vendedorId && !enCarrito(p.id)),
    falta,
    prefs,
    tallesCarrito,
  ).slice(0, 8);
  if (!lista.length) return null;

  return (
    <div className="mt-3 border-t border-carbon/5 pt-3">
      <p className="mb-2 flex items-center gap-1.5 text-[13px] font-bold text-violeta">
        <Sparkles className="h-4 w-4" />
        {falta > 0 ? `Sumá de esta tienda: te faltan ${gs(falta)} para ${meta}` : 'Sumá de esta tienda'}
      </p>
      <div className="sin-scroll -mx-4 flex gap-3 overflow-x-auto px-4 pb-1">
        {lista.map(({ p, ayuda, talle }) => (
          <div key={p.id} className="w-32 shrink-0">
            <Link href={`/prenda/${p.id}`} className="relative block aspect-[3/4] overflow-hidden rounded-xl bg-lavanda">
              <img src={urlFoto(p.fotos?.[0])} alt="" className="h-full w-full object-cover" />
              {ayuda ? (
                <span className="absolute left-1 top-1 rounded-full bg-lila px-2 py-0.5 text-[10px] font-extrabold text-violeta">Con esta llegás</span>
              ) : talle ? (
                <span className="absolute left-1 top-1 rounded-full bg-white/90 px-2 py-0.5 text-[10px] font-bold text-violeta">Tu talle</span>
              ) : null}
            </Link>
            <p className="mt-1 truncate text-[12px] font-semibold">{p.titulo}</p>
            <p className="flex items-baseline gap-1 text-[12px]">
              <span className="font-extrabold text-violeta">{gs(p.precio_gs)}</span>
              {(p.descuento_pct ?? 0) > 0 && p.precio_lista_gs ? <span className="text-[10px] text-carbon-500 line-through">{gs(p.precio_lista_gs)}</span> : null}
            </p>
            <p className="text-[11px] text-carbon-500">{textoTalle(p.talle)}</p>
            <button
              className="mt-1 flex h-8 w-full items-center justify-center gap-1 rounded-full border-2 border-violeta text-[12px] font-bold text-violeta hover:bg-lavanda"
              onClick={() =>
                agregar({
                  id: p.id,
                  titulo: p.titulo,
                  precio_gs: p.precio_gs,
                  talle: p.talle,
                  foto: p.fotos?.[0] ?? '',
                  vendedor_id: p.vendedor_id,
                  vendedor_alias: p.vendedor_alias || alias || NOMBRE_TIENDA_OCULTO,
                })
              }
            >
              <Plus className="h-3.5 w-3.5" /> Agregar
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
