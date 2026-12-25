'use client';

import { useState } from 'react';
import {
  BadgePercent, BarChart3, Boxes, Calculator, CalendarDays, ChevronDown, CircleDashed, Crown, Handshake, Megaphone, Package, PackageOpen, Receipt, Rocket, Settings, Shirt,
  ShoppingBasket, ShoppingCart, Sparkles, Store, TrendingUp, Truck, UserCog, Users, Wallet, type LucideIcon,
} from 'lucide-react';
import type { Insignias } from '@/lib/panelVendedor';
import { IconoApp } from '@/components/panel/IconoApp';

type Herramienta = { id: string; nombre: string; href: string; icono: LucideIcon };
const HERRAMIENTAS: Herramienta[] = [
  { id: 'prendas', nombre: 'Mis prendas', href: '/vender/prendas', icono: Shirt },
  { id: 'pedidos', nombre: 'Pedidos', href: '/vender/pedidos', icono: Package },
  { id: 'finanzas', nombre: 'Finanzas', href: '/vender/cobros', icono: Wallet },
  { id: 'clientes', nombre: 'Clientes', href: '/vender/clientes', icono: Users },
  { id: 'estadisticas', nombre: 'Estadísticas', href: '/vender/estadisticas', icono: BarChart3 },
  { id: 'tienda', nombre: 'Mi tienda', href: '/vender/tienda', icono: Store },
  { id: 'ads', nombre: 'Pasamanos Ads', href: '/anunciar', icono: Megaphone },
  { id: 'club', nombre: 'Pasamanos Club', href: '/vender/club', icono: Crown },
  { id: 'envios', nombre: 'Envíos', href: '/vender/pedidos?ver=envios', icono: Truck },
  { id: 'inventario', nombre: 'Inventario', href: '/vender/inventario', icono: Boxes },
  { id: 'tendencias', nombre: 'Tendencias del mercado', href: '/vender/tendencias', icono: TrendingUp },
  { id: 'emprende', nombre: 'Pasamanos Emprende', href: '/vender/emprende', icono: Rocket },
  // Accesos que ya estaban en el panel y siguen disponibles en «Ver todas»
  { id: 'ofertas', nombre: 'Ofertas recibidas', href: '/vender/ofertas', icono: Handshake },
  { id: 'caja', nombre: 'Punto de venta y caja', href: '/vender/caja', icono: Calculator },
  { id: 'historias', nombre: 'Mis historias', href: '/vender/historias', icono: CircleDashed },
  { id: 'mayoristas', nombre: 'Mayoristas', href: '/mayoristas', icono: PackageOpen },
  { id: 'plan', nombre: 'Mi plan', href: '/vender/suscripcion', icono: Sparkles },
  { id: 'datos', nombre: 'Mis datos', href: '/vender/datos', icono: Settings },
];
const INICIALES = 9;
const INICIALES_ANCHO = 12;

const deLista = (id: string, cambios?: Partial<Herramienta>) => ({ ...HERRAMIENTAS.find((h) => h.id === id)!, ...cambios });
/** Plan Profesional: primero la gestión del negocio (0105), después lo demás del panel */
const DE_NEGOCIO: Herramienta[] = [
  deLista('inventario'),
  { id: 'venta', nombre: 'Registrar venta', href: '/vender/caja/nueva', icono: ShoppingCart },
  { id: 'compras', nombre: 'Compras y proveedores', href: '/vender/compras', icono: ShoppingBasket },
  { id: 'cobranzas', nombre: 'Cobranzas y cuotas', href: '/vender/cobranzas', icono: CalendarDays },
  deLista('clientes'),
  deLista('caja', { nombre: 'Caja' }),
  { id: 'gastos', nombre: 'Gastos', href: '/vender/gastos', icono: Receipt },
  deLista('finanzas', { href: '/vender/finanzas' }),
  deLista('estadisticas'),
  { id: 'empleados', nombre: 'Empleados y sueldos', href: '/vender/empleados', icono: UserCog },
  { id: 'promociones', nombre: 'Promociones', href: '/vender/multiplica', icono: BadgePercent },
  deLista('envios'),
  deLista('prendas'),
  deLista('pedidos'),
  deLista('tienda'),
];
const PROFESIONAL = [...DE_NEGOCIO, ...HERRAMIENTAS.filter((h) => !DE_NEGOCIO.some((n) => n.id === h.id))];

/** Cuadrícula de accesos del panel, estilo pantalla de inicio del celular: ícono, nombre e insignia. */
export function Herramientas({ insignias, negocio = false }: { insignias: Insignias; negocio?: boolean }) {
  const [todas, setTodas] = useState(false);
  const lista = negocio ? PROFESIONAL : HERRAMIENTAS;
  const iniciales = negocio ? DE_NEGOCIO.length : INICIALES;
  const hayOcultas = lista.slice(iniciales).some((h) => insignias[h.id]);

  return (
    <section className="mt-6" aria-labelledby="herramientas-titulo">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 id="herramientas-titulo" className="text-[clamp(16px,4.6vw,18px)] font-extrabold text-tinta">Herramientas de mi tienda</h2>
        <button
          type="button"
          onClick={() => setTodas(!todas)}
          aria-expanded={todas}
          aria-controls="herramientas"
          className="relative -mr-2 flex h-10 shrink-0 items-center gap-1 px-2 text-[13px] font-bold text-violeta"
        >
          {todas ? 'Ver menos' : 'Ver todas'}
          <ChevronDown className={`h-4 w-4 transition-transform ${todas ? 'rotate-180' : ''}`} />
          {!todas && hayOcultas && <span className="absolute right-0.5 top-1.5 h-2 w-2 rounded-full bg-insignia" aria-label="Hay novedades" />}
        </button>
      </div>
      <ul id="herramientas" className="grid grid-cols-3 gap-x-2 gap-y-4 md:grid-cols-6">
        {lista.map(({ id, nombre, href, icono: Icono }, i) => (
          <li key={id} className={todas || i < iniciales ? '' : i < INICIALES_ANCHO ? 'hidden md:block' : 'hidden'}>
            <IconoApp nombre={nombre} href={href} icono={Icono} insignia={insignias[id]} />
          </li>
        ))}
      </ul>
    </section>
  );
}
