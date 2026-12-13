'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const TABS = [
  { href: '/admin/pasamanos-envios', label: 'Resumen y comercios', exacta: true },
  { href: '/admin/pasamanos-envios/envios', label: 'Envíos' },
  { href: '/admin/pasamanos-envios/rutas', label: 'Rutas' },
  { href: '/admin/pasamanos-envios/pagos', label: 'Pagos y reembolsos' },
  { href: '/admin/pasamanos-envios/liquidaciones', label: 'Liquidaciones' },
  { href: '/admin/pasamanos-envios/siniestros', label: 'Siniestros y reserva' },
  { href: '/admin/pasamanos-envios/conductores', label: 'Conductores' },
  { href: '/admin/pasamanos-envios/parametros', label: 'Parámetros' },
];

export function NavEnvios() {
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
