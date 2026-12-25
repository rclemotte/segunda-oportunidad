import Link from 'next/link';
import { ChevronDown, ChevronRight, type LucideIcon } from 'lucide-react';

export const PERIODOS_NUMEROS = [7, 30, 90] as const;
export const periodoElegido = (valor?: string) => PERIODOS_NUMEROS.find((d) => String(d) === valor) ?? 30;

export type Numero = { titulo: string; valor: string; icono: LucideIcon; href: string };
export type Detalle = Numero & { nota: string };

/** Cuatro números del período con 7, 30 y 90 días; el resto va plegado abajo para no llenar el inicio. */
export function Numeros({ base, dias, datos, tituloDetalles, detalles, nota }: { base: string; dias: number; datos: Numero[]; tituloDetalles: string; detalles: Detalle[]; nota?: string }) {
  return (
    <section id="numeros" className="mt-5 scroll-mt-20" aria-labelledby="numeros-titulo">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 id="numeros-titulo" className="whitespace-nowrap text-[clamp(16px,4.6vw,18px)] font-extrabold text-tinta">Los números</h2>
        <div className="flex gap-1">
          {PERIODOS_NUMEROS.map((d) => (
            <Link
              key={d}
              href={`${base}?periodo=${d}`}
              scroll={false}
              aria-current={d === dias ? 'true' : undefined}
              className={`chip whitespace-nowrap px-[clamp(8px,2.6vw,12px)] text-[12px] ${d === dias ? 'chip-activo' : ''}`}
            >
              {d} días
            </Link>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-1.5 min-[375px]:grid-cols-[1.6fr_1.35fr_1fr_1.05fr] lg:grid-cols-4 lg:gap-3">
        {datos.map(({ titulo, valor, icono: Icono, href }) => (
          <Link key={titulo} href={href} className="tarjeta flex min-w-0 flex-col rounded-2xl px-2 py-2.5 transition hover:bg-violeta-50 min-[375px]:px-1 min-[375px]:text-center lg:p-4 lg:text-left">
            <Icono className="h-[18px] w-[18px] text-violeta min-[375px]:mx-auto lg:mx-0" aria-hidden />
            <span className="mt-1 text-[10.5px] font-semibold leading-tight text-carbon-500 lg:text-[12px]">{titulo}</span>
            <span className="mt-auto whitespace-nowrap pt-0.5 text-[clamp(12px,3.2vw,14.5px)] font-extrabold text-tinta lg:text-lg">{valor}</span>
          </Link>
        ))}
      </div>
      {nota && <p className="mt-1.5 text-[11.5px] text-carbon-500">{nota}</p>}

      <details className="tarjeta group mt-2.5 rounded-2xl">
        <summary className="flex min-h-[44px] cursor-pointer list-none items-center gap-2 px-3.5 text-[13px] font-bold text-violeta [&::-webkit-details-marker]:hidden">
          <span className="flex-1">{tituloDetalles}</span>
          <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" aria-hidden />
        </summary>
        <ul className="divide-y divide-violeta-100 border-t border-violeta-100 px-3.5">
          {detalles.map(({ titulo, nota: n, valor, icono: Icono, href }) => (
            <li key={titulo}>
              <Link href={href} className="flex items-center gap-3 py-2.5">
                <Icono className="h-5 w-5 shrink-0 text-violeta" aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] font-bold leading-tight text-tinta">{titulo}</span>
                  <span className="block text-[11.5px] leading-tight text-carbon-500">{n}</span>
                </span>
                <b className="shrink-0 text-[14px] text-tinta">{valor}</b>
                <ChevronRight className="h-4 w-4 shrink-0 text-violeta" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}
