'use client';

import Link from 'next/link';
import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Pause, Pencil, Play, RefreshCw, Trash2 } from 'lucide-react';
import { cambiarEstadoPrenda, republicarPrenda } from '../publicar/actions';

export function AccionesPrenda({ id, estado, republicar }: { id: string; estado: string; republicar: boolean }) {
  const [pendiente, start] = useTransition();
  const router = useRouter();
  if (estado === 'reservada' || estado === 'vendida') return null;

  const cambiar = (e: 'activa' | 'pausada' | 'retirada') =>
    start(async () => {
      const r = await cambiarEstadoPrenda(id, e);
      if (r.error) alert(r.error);
      router.refresh();
    });

  const hacerRepublicar = () =>
    start(async () => {
      const r = await republicarPrenda(id);
      if (r.error) alert(r.error);
      router.refresh();
    });

  const btn = 'grid h-9 w-9 place-items-center rounded-full text-violeta hover:bg-lavanda disabled:opacity-40';
  return (
    <div className="flex shrink-0 flex-col items-end gap-1">
      {republicar && (
        <button
          className="inline-flex h-8 items-center gap-1 rounded-full bg-lima px-3 text-[12px] font-bold text-violeta disabled:opacity-40"
          disabled={pendiente}
          onClick={hacerRepublicar}
        >
          <RefreshCw className="h-3.5 w-3.5" /> Republicar
        </button>
      )}
    <div className="flex gap-0.5">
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
    </div>
  );
}
