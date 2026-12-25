'use client';

import { Home, Package, PackageCheck, ShieldCheck, Truck, User } from 'lucide-react';
import { BarraApp } from '@/components/BarraApp';
import { pendiente } from '@/lib/panelVendedor';

/** Barra inferior del celular en Logística; el botón del centro lleva a lo que hay que despachar. */
export function BarraLogistica({ paso, esAdmin, porDespachar }: { paso?: string; esAdmin: boolean; porDespachar: number }) {
  return (
    <BarraApp
      titulo="Menú de logística"
      items={[
        { label: 'Inicio', icono: Home, href: '/logistica', activo: !paso },
        { label: 'En curso', icono: Package, href: '/logistica?paso=curso', activo: paso === 'curso' },
        { label: 'Despachar', icono: Truck, href: '/logistica?paso=generar_envio', central: true, activo: paso === 'generar_envio', insignia: pendiente(porDespachar) },
        { label: 'Entregas', icono: PackageCheck, href: '/logistica?paso=entrega', activo: paso === 'entrega' },
        esAdmin ? { label: 'Admin', icono: ShieldCheck, href: '/admin' } : { label: 'Mi perfil', icono: User, href: '/cuenta' },
      ]}
    />
  );
}
