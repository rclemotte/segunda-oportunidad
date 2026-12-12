'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const TABS = [
  { href: '/admin/envios', label: 'Formas de envío' },
  { href: '/admin/envios/sucursales', label: 'Sucursales en el mapa' },
  { href: '/admin/envios/calendario', label: 'Horarios y feriados' },
  { href: '/admin/envios/transportadoras', label: 'Transportadoras' },
  { href: '/admin/envios/conciliacion', label: 'Conciliación' },
  { href: '/admin/envios/reportes', label: 'Reportes' },
  { href: '/transportadora', label: 'Panel Multienvíos ↗' },
];

export function SubNavEnvios() {
  const ruta = usePathname();
  return (
    <nav className="flex flex-wrap gap-2 text-sm">
      {TABS.map((t) => (
        <Link key={t.href} href={t.href} className={`rounded-full px-3 py-1.5 font-bold ${ruta === t.href ? 'bg-violeta text-white' : 'bg-lavanda text-violeta'}`}>
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
