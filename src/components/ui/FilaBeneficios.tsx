import { Percent, ShieldCheck, Truck, type LucideIcon } from 'lucide-react';

type Beneficio = { icono: LucideIcon; titulo: string; texto: string };

const BASE: Beneficio[] = [
  { icono: ShieldCheck, titulo: 'Compra protegida', texto: 'Tu dinero seguro en Pasamanos' },
  { icono: Truck, titulo: 'Envíos nacionales', texto: 'A todo el Paraguay' },
  { icono: Percent, titulo: 'Descuentos por combo', texto: 'Ahorrá llevando varias prendas' },
];

/** Franja fina de beneficios: en el celular una sola línea, ícono chico al lado del texto. */
export function FilaBeneficios({ items = BASE }: { items?: Beneficio[] }) {
  return (
    <div className="grid grid-cols-3 divide-x divide-violeta-200/70 rounded-xl bg-violeta-50 py-1.5 md:rounded-2xl md:py-2.5">
      {items.map(({ icono: Icono, titulo, texto }) => (
        <div key={titulo} className="flex items-center justify-center gap-1 px-1 md:gap-2.5 md:px-4">
          <Icono className="h-3.5 w-3.5 shrink-0 text-violeta md:h-[18px] md:w-[18px]" />
          <span className="min-w-0">
            <span className="block text-[10.5px] font-bold leading-tight text-tinta md:text-[13px]">{titulo}</span>
            <span className="hidden truncate text-[12px] text-carbon-500 lg:block">{texto}</span>
          </span>
        </div>
      ))}
    </div>
  );
}
