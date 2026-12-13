import Link from 'next/link';
import { Building2, ChevronRight } from 'lucide-react';
import type { ItemAnuncio } from '@/lib/anuncios';
import { Patrocinado } from './Patrocinado';
import { Impresion } from './Impresion';
import { urlClic } from '@/lib/anunciosVistos';

/** Mayoristas: proveedores que pagaron para destacarse (Pasamanos Ads). */
export function ProveedoresPatrocinados({ items }: { items: ItemAnuncio[] }) {
  if (!items.length) return null;
  return (
    <section className="mb-6">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((p) => (
          <Link key={p.pieza_id} href={urlClic(p.pieza_id, p.enlace || '/mayoristas/lotes')} prefetch={false} className="tarjeta flex items-center gap-3 p-4 transition hover:bg-lavanda/40">
            <Impresion pieza={p.pieza_id} campana={p.campana_id} />
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-violeta text-lila">
              <Building2 className="h-6 w-6" />
            </span>
            <span className="min-w-0 flex-1">
              <Patrocinado className="mb-1" />
              <span className="block truncate font-bold text-violeta">{p.nombre}</span>
              <span className="block truncate text-[12px] text-carbon-500">
                {[p.rubro, p.ciudad].filter(Boolean).join(' · ') || 'Proveedor mayorista'}
                {' · '}
                {(p.lotes?.length ?? 0) === 1 ? '1 lote disponible' : `${p.lotes?.length ?? 0} lotes disponibles`}
              </span>
            </span>
            <ChevronRight className="h-5 w-5 shrink-0 text-violeta" />
          </Link>
        ))}
      </div>
    </section>
  );
}
