'use client';

import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Eye, EyeOff, Loader2, Star, Trash2 } from 'lucide-react';
import { moderarHistoria } from './actions';

export function AccionesHistoria({ id, oculta, destacada }: { id: string; oculta: boolean; destacada: boolean }) {
  const [pendiente, start] = useTransition();
  const router = useRouter();
  const hacer = (a: Parameters<typeof moderarHistoria>[1]) => {
    if (a === 'borrar' && !confirm('¿Borrar la historia y su foto? No se puede deshacer.')) return;
    start(async () => {
      const r = await moderarHistoria(id, a);
      if (r.error) alert(r.error);
      router.refresh();
    });
  };
  const btn = 'inline-flex h-8 items-center gap-1 rounded-full border px-2.5 text-[12px] font-bold disabled:opacity-50';
  return (
    <div className="flex flex-wrap gap-1.5">
      {pendiente && <Loader2 className="h-4 w-4 animate-spin text-violeta" />}
      <button type="button" disabled={pendiente} onClick={() => hacer(oculta ? 'mostrar' : 'ocultar')} className={`${btn} border-violeta-200 text-violeta`}>
        {oculta ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />} {oculta ? 'Mostrar' : 'Ocultar'}
      </button>
      <button
        type="button"
        disabled={pendiente}
        onClick={() => hacer(destacada ? 'quitar_destacada' : 'destacar')}
        className={`${btn} ${destacada ? 'border-lima bg-lima text-tinta' : 'border-violeta-200 text-violeta'}`}
      >
        <Star className="h-3.5 w-3.5" /> {destacada ? 'Destacada' : 'Destacar'}
      </button>
      <button type="button" disabled={pendiente} onClick={() => hacer('borrar')} className={`${btn} border-error/30 text-error`}>
        <Trash2 className="h-3.5 w-3.5" /> Borrar
      </button>
    </div>
  );
}
