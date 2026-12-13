import { Percent, ShieldCheck, Truck, type LucideIcon } from 'lucide-react';

type Beneficio = { icono: LucideIcon; titulo: string; texto: string };

const BASE: Beneficio[] = [
  { icono: ShieldCheck, titulo: 'Compra protegida', texto: 'Tu dinero seguro en Pasamanos' },
  { icono: Truck, titulo: 'Envíos nacionales', texto: 'A todo el Paraguay' },
  { icono: Percent, titulo: 'Descuentos por combo', texto: 'Ahorrá llevando varias prendas' },
];

/** Fila de beneficios con íconos (estilo 25 Store). En celular: 3 columnas compactas. */
export function FilaBeneficios({ items = BASE }: { items?: Beneficio[] }) {
  return (
    <div className="grid grid-cols-3 divide-x divide-violeta-200/70 rounded-2xl border border-violeta-100 bg-violeta-50 py-3 md:py-4">
      {items.map(({ icono: Icono, titulo, texto }) => (
        <div key={titulo} className="flex flex-col items-center gap-1.5 px-2 text-center md:flex-row md:justify-center md:gap-3 md:px-5 md:text-left">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white text-violeta shadow-sm md:h-11 md:w-11">
            <Icono className="h-[18px] w-[18px] md:h-5 md:w-5" />
          </span>
          <span>
            <span className="block text-[12px] font-bold leading-tight text-tinta md:text-[14px]">{titulo}</span>
            <span className="hidden text-[12px] text-carbon-500 md:block">{texto}</span>
          </span>
        </div>
      ))}
    </div>
  );
}
