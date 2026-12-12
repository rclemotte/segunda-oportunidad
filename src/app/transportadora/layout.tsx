import Link from 'next/link';
import { requerirTransportadora } from '@/lib/sesion';
import { SUBROLES, puede } from '@/lib/envios';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Panel de transportadora' };

export default async function LayoutTransportadora({ children }: { children: React.ReactNode }) {
  const { nombreTransportadora, subrol, interno } = await requerirTransportadora();
  return (
    <div className="contenedor pt-4 md:pt-8">
      <div className="flex flex-wrap items-end gap-x-4 gap-y-1">
        <h1 className="text-2xl font-extrabold text-violeta">{nombreTransportadora} · Envíos Pasamanos</h1>
        <p className="text-sm text-carbon-500">{interno ? 'Vista de Logística' : SUBROLES[subrol]?.nombre}</p>
      </div>
      <nav className="sin-scroll -mx-4 mt-3 flex gap-2 overflow-x-auto px-4 md:mx-0 md:px-0">
        <Link href="/transportadora" className="chip shrink-0">Envíos</Link>
        <Link href="/transportadora/mapa" className="chip shrink-0">Mapa</Link>
        <Link href="/transportadora/lotes" className="chip shrink-0">Lotes mayoristas</Link>
        <Link href="/transportadora/importar" className="chip shrink-0">Importar / exportar</Link>
        {puede(subrol, 'equipo') && !interno && <Link href="/transportadora/equipo" className="chip shrink-0">Equipo</Link>}
      </nav>
      <div className="mt-4">{children}</div>
    </div>
  );
}
