'use client';

import { AlertTriangle, Boxes, CalendarClock, CheckCheck, FileSpreadsheet, HandCoins, House, MapPinned, PackageCheck, PackageOpen, ShieldCheck, Truck, Undo2, Warehouse } from 'lucide-react';
import type { Insignias } from '@/lib/panelVendedor';
import { Accesos, type Acceso } from '@/components/panel/Accesos';

const ACCESOS: Acceso[] = [
  { id: 'coordinar_vendedor', nombre: 'Horario del vendedor', href: '/logistica?paso=coordinar_vendedor', icono: CalendarClock },
  { id: 'coordinar_comprador', nombre: 'Horario del comprador', href: '/logistica?paso=coordinar_comprador', icono: House },
  { id: 'generar_envio', nombre: 'Generar el delivery', href: '/logistica?paso=generar_envio', icono: PackageOpen },
  { id: 'en_camino', nombre: 'En camino', href: '/logistica?paso=en_camino', icono: Truck },
  { id: 'entrega', nombre: 'Entregas informadas', href: '/logistica?paso=entrega', icono: PackageCheck },
  { id: 'entregados', nombre: 'Entregados', href: '/logistica?paso=entregados', icono: CheckCheck },
  { id: 'transportadora', nombre: 'Transportadora', href: '/transportadora', icono: Warehouse },
  { id: 'incidencias', nombre: 'Incidencias', href: '/transportadora?b=incidencias', icono: AlertTriangle },
  { id: 'mapa', nombre: 'Mapa de envíos', href: '/transportadora/mapa', icono: MapPinned },
  { id: 'devoluciones', nombre: 'Devoluciones', href: '/transportadora?b=devoluciones', icono: Undo2 },
  { id: 'lotes', nombre: 'Lotes mayoristas', href: '/transportadora/lotes', icono: Boxes },
  { id: 'planilla', nombre: 'Importar y exportar', href: '/transportadora/importar', icono: FileSpreadsheet },
];
/** Montos y datos bancarios: solo administradores */
const DE_ADMIN: Acceso[] = [
  { id: 'pagos', nombre: 'Pagar a vendedores', href: '/logistica?paso=pagos', icono: HandCoins },
  { id: 'admin', nombre: 'Administración', href: '/admin', icono: ShieldCheck },
];

export function AccesosLogistica({ insignias, esAdmin }: { insignias: Insignias; esAdmin: boolean }) {
  const lista = esAdmin ? [...ACCESOS.slice(0, 6), DE_ADMIN[0], ...ACCESOS.slice(6), DE_ADMIN[1]] : ACCESOS;
  return <Accesos titulo="Herramientas" principales={lista} insignias={insignias} />;
}
