'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const TABS = [
  { href: '/admin', label: 'Pagos por validar' },
  { href: '/admin/tareas', label: 'Tareas' },
  { href: '/admin/pedidos', label: 'Pedidos' },
  { href: '/admin/entregas', label: 'Entregas' },
  { href: '/admin/envios', label: 'Envíos' },
  { href: '/admin/pasamanos-envios', label: 'Pasamanos Envíos' },
  { href: '/logistica', label: 'Logística ↗' },
  { href: '/admin/vendedores', label: 'Vendedores' },
  { href: '/admin/ventas', label: 'Ventas por vendedor' },
  { href: '/admin/suscripciones', label: 'Suscripciones' },
  { href: '/admin/planes', label: 'Planes' },
  { href: '/admin/promociones', label: 'Promociones' },
  { href: '/admin/club', label: 'Club' },
  { href: '/admin/ads', label: 'Ads' },
  { href: '/admin/cupones', label: 'Cupones' },
  { href: '/admin/financieras', label: 'Entidades financieras' },
  { href: '/admin/carritos', label: 'Carritos' },
  { href: '/admin/reportes', label: 'Reportes' },
  { href: '/admin/mayoristas', label: 'Mayoristas' },
  { href: '/admin/liquidaciones', label: 'Liquidaciones' },
  { href: '/admin/prendas', label: 'Prendas' },
];

const TAB_SOCIOS = { href: '/admin/finanzas', label: 'Finanzas' };

export function NavAdmin({ socio = false }: { socio?: boolean }) {
  const ruta = usePathname();
  const tabs = socio ? [...TABS, TAB_SOCIOS] : TABS;
  return (
    <nav className="sin-scroll -mx-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:flex-wrap md:overflow-visible md:px-0">
      {tabs.map((t) => (
        <Link key={t.href} href={t.href} className={`chip shrink-0 ${(t.href === '/admin' ? ruta === t.href : ruta.startsWith(t.href)) ? 'chip-activo' : ''}`}>
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
