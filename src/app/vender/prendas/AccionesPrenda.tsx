'use client';

import Link from 'next/link';
import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Pause, Pencil, Play, RefreshCw, Star, Trash2 } from 'lucide-react';
import { cambiarEstadoPrenda, destacarPrenda, republicarPrenda } from '../publicar/actions';

export function AccionesPrenda({
  id,
  estado,
  destacada = false,
  puedeDestacar = false,
  editable = false,
}: {
  id: string;
  estado: string;
  destacada?: boolean;
  puedeDestacar?: boolean;
  /** Agotada con inventario: se puede abrir para reponer stock */
  editable?: boolean;
}) {
  const [pendiente, start] = useTransition();
  const router = useRouter();
  const btn = 'grid h-9 w-9 place-items-center rounded-full text-violeta hover:bg-lavanda disabled:opacity-40';
  if (estado === 'vendida' && editable) {
    return (
      <Link href={`/vender/prendas/${id}`} className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full bg-lila px-3 text-[12px] font-bold text-violeta">
        Reponer stock
      </Link>
    );
  }
  if (estado === 'reservada' || estado === 'vendida') return null;

  const alternarDestacada = () =>
    start(async () => {
      const r = await destacarPrenda(id, !destacada);
      if (r.error) alert(r.error);
      router.refresh();
    });

  const cambiar = (e: 'activa' | 'pausada' | 'retirada') =>
    start(async () => {
      const r = await cambiarEstadoPrenda(id, e);
      if (r.error) alert(r.error);
      router.refresh();
    });

  return (
    <div className="flex shrink-0 gap-0.5">
      {puedeDestacar && (
        <button className={btn} disabled={pendiente} onClick={alternarDestacada} aria-label={destacada ? 'Quitar de destacados' : 'Destacar'} aria-pressed={destacada}>
          <Star className={`h-4 w-4 ${destacada ? 'fill-lila text-violeta' : ''}`} />
        </button>
      )}
      <Link href={`/vender/prendas/${id}`} className={btn} aria-label="Editar"><Pencil className="h-4 w-4" /></Link>
      {estado === 'activa' ? (
        <button className={btn} disabled={pendiente} onClick={() => cambiar('pausada')} aria-label="Pausar"><Pause className="h-4 w-4" /></button>
      ) : (
        <button className={btn} disabled={pendiente} onClick={() => cambiar('activa')} aria-label="Publicar"><Play className="h-4 w-4" /></button>
      )}
      <button
        className={`${btn} text-error hover:bg-error-bg`}
        disabled={pendiente}
        onClick={() => confirm('¿Retirar esta prenda? Deja de verse en el catálogo.') && cambiar('retirada')}
        aria-label="Retirar"
      >
        <Trash2 className="h-4 w-4" />
      </button>
    </div>
  );
}

/** Botón Republicar con texto, debajo del nombre de la prenda en Mis prendas.
 *  `urgente`: vence en 2 días o menos o ya venció → violeta lleno para que se vea más. */
export function BotonRepublicarChico({ id, urgente = false, esperaHoras = 0 }: { id: string; urgente?: boolean; esperaHoras?: number }) {
  const [pendiente, start] = useTransition();
  const router = useRouter();
  if (esperaHoras > 0)
    return (
      <p className="mt-2 inline-flex items-center gap-1.5 text-[12px] font-semibold text-carbon-500">
        <RefreshCw className="h-3.5 w-3.5" /> Republicada hoy · de nuevo en {esperaHoras} h
      </p>
    );
  return (
    <button
      className={`mt-2 inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-bold disabled:opacity-40 ${
        urgente ? 'bg-violeta text-white shadow-[0_4px_14px_rgba(111,29,190,0.30)]' : 'bg-lila text-violeta hover:bg-lila-600'
      }`}
      disabled={pendiente}
      onClick={() =>
        start(async () => {
          const r = await republicarPrenda(id);
          if (r.error) alert(r.error);
          router.refresh();
        })
      }
      title="Vuelve a contar los días de tu plan y sube al principio"
    >
      <RefreshCw className={`h-4 w-4 ${pendiente ? 'animate-spin' : ''}`} /> {pendiente ? 'Republicando…' : 'Republicar'}
    </button>
  );
}

/** Botón grande de Republicar para la pantalla de edición de la prenda */
export function BotonRepublicar({ id, texto, esperaHoras = 0 }: { id: string; texto: string; esperaHoras?: number }) {
  const [pendiente, start] = useTransition();
  const router = useRouter();
  return (
    <div className="tarjeta mb-4 flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
      <p className="min-w-0 flex-1 text-[13px] text-carbon-500">{texto}</p>
      <button
        className="btn-primario h-11 shrink-0"
        disabled={pendiente || esperaHoras > 0}
        onClick={() =>
          start(async () => {
            const r = await republicarPrenda(id);
            if (r.error) alert(r.error);
            router.refresh();
          })
        }
      >
        <RefreshCw className={`h-4 w-4 ${pendiente ? 'animate-spin' : ''}`} /> {pendiente ? 'Republicando…' : esperaHoras > 0 ? `Podés en ${esperaHoras} h` : 'Republicar ahora'}
      </button>
    </div>
  );
}
