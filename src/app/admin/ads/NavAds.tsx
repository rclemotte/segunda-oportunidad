'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const TABS = [
  { href: '/admin/ads', label: 'Resumen', exacta: true },
  { href: '/admin/ads/campanas', label: 'Campañas' },
  { href: '/admin/ads/pagos', label: 'Pagos, recibos y reembolsos' },
  { href: '/admin/ads/medicion', label: 'Medición' },
  { href: '/admin/ads/ingresos', label: 'Ingresos' },
  { href: '/admin/ads/denuncias', label: 'Denuncias' },
  { href: '/admin/ads/paquetes', label: 'Paquetes' },
  { href: '/admin/ads/anunciantes', label: 'Anunciantes' },
  { href: '/admin/ads/espacios', label: 'Espacios, tarifas y ocupación' },
  { href: '/admin/ads/parametros', label: 'Parámetros' },
];

export function NavAds() {
  const ruta = usePathname();
  return (
    <nav className="flex flex-wrap gap-2 border-b border-carbon/10 pb-3 text-sm">
      {TABS.map((t) => {
        const activa = t.exacta ? ruta === t.href : ruta.startsWith(t.href);
        return (
          <Link key={t.href} href={t.href} className={`rounded-full px-3 py-1.5 font-bold ${activa ? 'bg-violeta text-white' : 'text-violeta hover:bg-lavanda'}`}>
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
