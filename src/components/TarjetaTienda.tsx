import Link from 'next/link';
import { BadgeCheck, MapPin, Store } from 'lucide-react';
import type { Tienda } from '@/lib/tipos';

export function TarjetaTienda({ tienda }: { tienda: Tienda }) {
  return (
    <Link href={`/tienda/${tienda.slug || tienda.id}`} className="tarjeta flex items-center gap-3 p-4 transition hover:bg-lavanda/40">
      <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-violeta text-lg font-extrabold uppercase text-lima">
        {tienda.alias.trim().charAt(0) || <Store className="h-5 w-5" />}
      </span>
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1 truncate font-bold text-violeta">
          {tienda.alias}
          {tienda.verificada && <BadgeCheck className="h-4 w-4 shrink-0 text-ok" aria-label="Vendedor verificado" />}
        </p>
        <p className="flex items-center gap-1 text-[12px] text-carbon-500">
          <MapPin className="h-3 w-3" /> {tienda.ciudad} · {tienda.prendas_activas} {tienda.prendas_activas === 1 ? 'prenda' : 'prendas'}
        </p>
      </div>
      {tienda.premium && <span className="shrink-0 rounded-full bg-lima px-2.5 py-1 text-[11px] font-bold text-violeta">Destacada</span>}
    </Link>
  );
}

export function GrillaTiendas({ tiendas }: { tiendas: Tienda[] }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {tiendas.map((t) => (
        <TarjetaTienda key={t.id} tienda={t} />
      ))}
    </div>
  );
}
