import Link from 'next/link';
import { Check, ChevronRight, type LucideIcon } from 'lucide-react';

/** Tarjeta violeta de arriba de los paneles internos: quién es, cómo está todo, el dato principal y tres números. */
export function TarjetaPanel({
  rotulo,
  nombre,
  icono: Icono,
  pendientes,
  textoPendientes,
  principal,
  accion,
  datos,
}: {
  rotulo: string;
  nombre: string;
  icono: LucideIcon;
  /** Con 0 la pastilla dice «Al día» */
  pendientes: number;
  textoPendientes: string;
  principal: { titulo: string; valor: string };
  accion: { texto: string; href: string };
  datos: [string, string][];
}) {
  return (
    <section className="rounded-[24px] bg-degrade-violeta p-4 text-white shadow-flotante md:p-6" aria-label={rotulo}>
      <div className="flex items-center gap-3">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full border-2 border-white/80 bg-lila text-violeta">
          <Icono className="h-6 w-6" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[12px] leading-tight text-white/75">{rotulo}</p>
          <h1 className="truncate text-[clamp(18px,5.4vw,24px)] font-extrabold leading-tight">{nombre}</h1>
        </div>
        <span className={`flex h-8 shrink-0 items-center gap-1 rounded-full px-3 text-[12px] font-extrabold ${pendientes ? 'bg-white text-violeta-700' : 'bg-lima text-violeta-800'}`}>
          {pendientes ? `${pendientes} ${textoPendientes}` : 'Al día'}
          {!pendientes && <Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden />}
        </span>
      </div>

      <div className="mt-3 flex flex-wrap items-end justify-between gap-x-2 gap-y-2">
        <div>
          <p className="text-[12.5px] text-white/75">{principal.titulo}</p>
          <p className="whitespace-nowrap text-[clamp(22px,6.5vw,32px)] font-extrabold leading-tight">{principal.valor}</p>
        </div>
        <Link href={accion.href} className="flex h-10 items-center gap-1 whitespace-nowrap rounded-full border border-white/40 bg-white/10 px-3 text-[12.5px] font-bold transition hover:bg-white/20">
          {accion.texto} <ChevronRight className="h-4 w-4" aria-hidden />
        </Link>
      </div>

      <dl className="-mx-1 mt-3 grid grid-cols-[1.2fr_1.2fr_0.85fr] divide-x divide-white/20 border-t border-white/20 pt-3 text-center">
        {datos.map(([titulo, valor]) => (
          <div key={titulo} className="min-w-0 px-1">
            <dt className="text-[11.5px] text-white/75">{titulo}</dt>
            <dd className="whitespace-nowrap text-[clamp(11px,3.5vw,17px)] font-extrabold">{valor}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
