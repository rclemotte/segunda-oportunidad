import Link from 'next/link';

export type Pestana = { v: string; label: string; href: string };

/** Pantallas hermanas de una misma sección, cada una con su dirección */
export function Pestanas({ etiqueta, activa, pestanas }: { etiqueta: string; activa: string; pestanas: Pestana[] }) {
  return (
    <nav className="mb-4 flex rounded-2xl bg-lila p-1" aria-label={etiqueta}>
      {pestanas.map((p) => (
        <Link key={p.v} href={p.href} aria-current={activa === p.v ? 'page' : undefined} className={`grid h-10 min-w-0 flex-1 place-items-center rounded-xl text-[13px] font-bold ${activa === p.v ? 'bg-white text-violeta shadow-tarjeta' : 'text-carbon-500'}`}>{p.label}</Link>
      ))}
    </nav>
  );
}
