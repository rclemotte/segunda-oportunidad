import Link from 'next/link';

/** Inventario, compras y movimientos son una misma sección */
export function Pestanas({ activa, compras }: { activa: 'productos' | 'compras' | 'movimientos'; compras: boolean }) {
  const pestanas = [
    { v: 'productos', label: 'Productos', href: '/vender/inventario' },
    ...(compras ? [{ v: 'compras', label: 'Compras', href: '/vender/compras' }] : []),
    { v: 'movimientos', label: 'Movimientos', href: '/vender/inventario?ver=movimientos' },
  ];
  return (
    <nav className="mb-4 flex rounded-2xl bg-lila p-1" aria-label="Secciones del inventario">
      {pestanas.map((p) => (
        <Link key={p.v} href={p.href} aria-current={activa === p.v ? 'page' : undefined} className={`grid h-10 min-w-0 flex-1 place-items-center rounded-xl text-[13px] font-bold ${activa === p.v ? 'bg-white text-violeta shadow-tarjeta' : 'text-carbon-500'}`}>{p.label}</Link>
      ))}
    </nav>
  );
}
