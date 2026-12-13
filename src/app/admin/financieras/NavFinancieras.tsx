'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const TABS = [
  { href: '/admin/financieras/panel', label: 'Panel financiero' },
  { href: '/admin/financieras/cobros', label: 'Cobros' },
  { href: '/admin/financieras', label: 'Entidades financieras' },
  { href: '/admin/financieras/promociones', label: 'Promociones bancarias' },
  { href: '/admin/financieras/costos', label: 'Costos y rentabilidad' },
  { href: '/admin/financieras/productos', label: 'Productos y referidos' },
  { href: '/beneficios', label: 'Ver página Beneficios ↗' },
];

export function NavFinancieras() {
  const ruta = usePathname();
  return (
    <nav className="flex flex-wrap gap-2 border-b border-carbon/10 pb-3 text-sm">
      {TABS.map((t) => {
        const activa = t.href === '/admin/financieras' ? !/^\/admin\/financieras\/(panel|cobros|promociones|costos|productos)/.test(ruta) && ruta.startsWith(t.href) : ruta.startsWith(t.href);
        return (
          <Link key={t.href} href={t.href} className={`rounded-full px-3 py-1.5 font-bold ${activa ? 'bg-violeta text-white' : 'text-violeta hover:bg-lavanda'}`}>
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
