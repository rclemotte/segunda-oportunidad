import Link from 'next/link';
import { Check, ChevronLeft, Clock, Layers, Pause, Receipt, Ticket, Zap, type LucideIcon } from 'lucide-react';
import type { Herramienta } from '@/lib/multiplica';

export const ICONOS: Record<Herramienta, LucideIcon> = { cantidad: Layers, monto: Receipt, ofertas: Zap, cupones: Ticket };

/** Dos campos por fila solo si cada uno tiene lugar (150 px); si no, uno debajo del otro. */
export const DOS_CAMPOS = 'grid grid-cols-[repeat(auto-fit,minmax(min(100%,150px),1fr))] gap-3';
/** En iOS los campos de fecha traen un ancho mínimo propio que los hace salir de la tarjeta */
export const CAMPO_FECHA = 'campo block min-w-0 appearance-none !px-3 text-left';

/** Ícono cuadrado sobre lila, igual en toda la sección. */
export function IconoLila({ icono: Icono, chico = false }: { icono: LucideIcon; chico?: boolean }) {
  return (
    <span className={`grid shrink-0 place-items-center bg-lila text-violeta ${chico ? 'h-10 w-10 rounded-xl' : 'h-[52px] w-[52px] rounded-2xl'}`}>
      <Icono className={chico ? 'h-5 w-5' : 'h-7 w-7'} strokeWidth={1.9} aria-hidden />
    </span>
  );
}

const ESTADOS = {
  activa: { texto: 'Activa', clase: 'bg-lima-50 text-[#3F6B00]', icono: Check },
  programada: { texto: 'Programada', clase: 'bg-lila text-violeta-700', icono: Clock },
  pausada: { texto: 'Pausada', clase: 'bg-carbon/[0.06] text-carbon-500', icono: Pause },
  inactiva: { texto: 'Inactiva', clase: 'bg-carbon/[0.06] text-carbon-500', icono: null },
  terminada: { texto: 'Terminada', clase: 'bg-carbon/[0.06] text-carbon-500', icono: null },
  agotada: { texto: 'Agotado', clase: 'bg-alerta-bg text-alerta', icono: null },
};

export function EstadoPill({ estado, texto }: { estado: keyof typeof ESTADOS; texto?: string }) {
  const { texto: nombre, clase, icono: Icono } = ESTADOS[estado];
  return (
    <span className={`inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 text-[12px] font-bold ${clase}`}>
      {Icono && <Icono className="h-3.5 w-3.5" strokeWidth={2.6} aria-hidden />}
      {texto ?? nombre}
    </span>
  );
}

/** Marco de las pantallas de Multiplica. Los campos van a 16 px: con menos, el iPhone agranda la página al tocarlos. */
export function Pagina({ titulo, texto, volver, children }: { titulo: string; texto: string; volver: string; children: React.ReactNode }) {
  return (
    <div className="contenedor max-w-3xl pt-3 md:pt-8 [&_.campo]:text-base">
      <div className="mb-4 flex items-start gap-3">
        <Link href={volver} aria-label="Volver" className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-violeta-100 bg-white shadow-tarjeta hover:bg-violeta-50">
          <ChevronLeft className="h-5 w-5 text-violeta" aria-hidden />
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="text-[clamp(20px,6vw,28px)] font-extrabold leading-tight tracking-tight text-tinta">{titulo}</h1>
          <p className="mt-0.5 text-[clamp(13px,3.6vw,15px)] leading-snug text-carbon-500">{texto}</p>
        </div>
      </div>
      {children}
    </div>
  );
}

export function TituloSeccion({ id, children, accion }: { id: string; children: React.ReactNode; accion?: React.ReactNode }) {
  return (
    <div className="mb-3 flex min-h-10 items-center justify-between gap-2">
      <h2 id={id} className="text-[clamp(18px,5vw,22px)] font-extrabold tracking-tight text-tinta">{children}</h2>
      {accion}
    </div>
  );
}
