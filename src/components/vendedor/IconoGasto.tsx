import { Building2, Droplets, Landmark, Megaphone, PackageOpen, Receipt, Truck, Users, Wifi, Wrench, Zap, type LucideIcon } from 'lucide-react';

export const ICONO_GASTO: Record<string, LucideIcon> = {
  sueldos: Users, alquiler: Building2, electricidad: Zap, agua: Droplets, internet: Wifi, impuestos: Landmark, publicidad: Megaphone,
  transporte: Truck, mantenimiento: Wrench, materiales: PackageOpen, otros: Receipt,
};

export function IconoGasto({ categoria }: { categoria: string }) {
  const Icono = ICONO_GASTO[categoria] ?? Receipt;
  return <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-lila text-violeta"><Icono className="h-5 w-5" aria-hidden /></span>;
}
