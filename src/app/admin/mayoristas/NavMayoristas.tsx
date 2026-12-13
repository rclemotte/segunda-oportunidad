'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const TABS = [
  { href: '/admin/mayoristas', label: 'Reventa · catálogo', exacta: true },
  { href: '/admin/mayoristas/pedidos', label: 'Reventa · pedidos' },
  { href: '/admin/mayoristas/lotes', label: 'Lotes y remates' },
  { href: '/admin/mayoristas/lotes/pedidos', label: 'Pedidos de lotes' },
  { href: '/admin/mayoristas/proveedores', label: 'Proveedores' },
  { href: '/admin/mayoristas/reclamos', label: 'Reclamos y diferencias' },
  { href: '/admin/mayoristas/pagos', label: 'Pagos a proveedores' },
  { href: '/admin/mayoristas/precios', label: 'Precios de lotes' },
];

export function NavMayoristas() {
  const ruta = usePathname();
  return (
    <nav className="flex flex-wrap gap-2 border-b border-carbon/10 pb-3 text-sm">
      {TABS.map((t) => {
        const activa = t.exacta
          ? ruta === t.href || /^\/admin\/mayoristas\/(nuevo|[0-9a-f-]{36})$/.test(ruta)
          : t.href === '/admin/mayoristas/lotes'
            ? ruta.startsWith(t.href) && !ruta.startsWith('/admin/mayoristas/lotes/pedidos')
            : ruta.startsWith(t.href);
        return (
          <Link key={t.href} href={t.href} className={`rounded-full px-3 py-1.5 font-bold ${activa ? 'bg-violeta text-white' : 'text-violeta hover:bg-lavanda'}`}>
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
