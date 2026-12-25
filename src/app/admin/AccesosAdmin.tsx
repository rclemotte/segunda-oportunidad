'use client';

import {
  Activity, AlertTriangle, Banknote, BarChart3, BellRing, CircleDashed, CreditCard, Crown, FileBarChart, Filter, HandCoins, HardDrive, Landmark, LayoutGrid, ListChecks,
  Megaphone, MessageCircle, Package, PackageCheck, PackageOpen, PieChart, Receipt, Route, Share2, Shirt, ShoppingCart, Sparkles, Store, Tag, Ticket, Truck, Users, Wallet,
  Warehouse, type LucideIcon,
} from 'lucide-react';
import type { Insignias } from '@/lib/panelVendedor';
import { Accesos, type Acceso } from '@/components/panel/Accesos';
import { gruposVisibles, type Seccion } from './menu';

/** Un ícono por sección de menu.ts. Una sección nueva sin ícono igual aparece, con uno genérico. */
const ICONOS: Record<string, LucideIcon> = {
  '/admin/pagos': Receipt,
  '/admin/tareas': ListChecks,
  '/admin/analisis': PieChart,
  '/admin/actividad': Activity,
  '/admin/usuarios': Users,
  '/admin/embudo': Filter,
  '/admin/espacio': HardDrive,
  '/admin/promociones?tab=alertas': AlertTriangle,
  '/admin/pedidos': Package,
  '/admin/entregas': PackageCheck,
  '/admin/carritos': ShoppingCart,
  '/admin/ventas': BarChart3,
  '/admin/envios': Banknote,
  '/admin/envios/conciliacion': Warehouse,
  '/admin/pasamanos-envios': Route,
  '/logistica': Truck,
  '/admin/vendedores': Store,
  '/admin/recordatorio': BellRing,
  '/admin/mensajes': MessageCircle,
  '/admin/prendas': Shirt,
  '/admin/planes': Sparkles,
  '/admin/suscripciones': CreditCard,
  '/admin/mayoristas': PackageOpen,
  '/admin/promociones': Tag,
  '/admin/cupones': Ticket,
  '/admin/club': Crown,
  '/admin/historias': CircleDashed,
  '/admin/categorias-inicio': LayoutGrid,
  '/admin/social': Share2,
  '/admin/ads': Megaphone,
  '/admin/finanzas': Wallet,
  '/admin/liquidaciones': HandCoins,
  '/admin/financieras/panel': Banknote,
  '/admin/financieras': Landmark,
  '/admin/reportes': FileBarChart,
};

/** Los del día a día, en orden: 9 en el celular, 12 en pantallas anchas */
const PRINCIPALES = [
  '/admin/pagos', '/admin/pedidos', '/logistica', '/admin/tareas', '/admin/vendedores', '/admin/prendas', '/admin/liquidaciones', '/admin/mensajes', '/admin/analisis',
  '/admin/entregas', '/admin/suscripciones', '/admin/usuarios',
];

const acceso = (s: Seccion): Acceso => ({ id: s.href, nombre: s.label, href: s.href, icono: ICONOS[s.href] ?? LayoutGrid });

export function AccesosAdmin({ socio, insignias, rutaPagos }: { socio: boolean; insignias: Insignias; rutaPagos: string }) {
  const grupos = gruposVisibles(socio).map((g) => ({
    nombre: g.label,
    accesos: g.secciones.map((s) => (s.href === '/admin/pagos' ? { ...acceso(s), href: rutaPagos } : acceso(s))),
  }));
  const todos = grupos.flatMap((g) => g.accesos);
  const principales = PRINCIPALES.flatMap((id) => todos.filter((a) => a.id === id));
  return <Accesos titulo="Herramientas" principales={principales} grupos={grupos} insignias={insignias} />;
}
