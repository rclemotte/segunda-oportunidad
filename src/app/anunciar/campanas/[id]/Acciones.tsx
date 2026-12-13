'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Loader2, Pause, Play, RefreshCw } from 'lucide-react';
import { Aviso } from '@/components/ui/Aviso';
import { pausarCampana, reanudarCampana, renovarCampana } from '../../actions';

export function AccionesCampana({ id, estado, desdeSugerido, hoy, renovable }: { id: string; estado: string; desdeSugerido: string; hoy: string; renovable: boolean }) {
  const router = useRouter();
  const [pendiente, start] = useTransition();
  const [abierto, setAbierto] = useState(false);
  const [desde, setDesde] = useState(desdeSugerido);
  const [acepta, setAcepta] = useState(false);
  const [error, setError] = useState('');

  const correr = (f: () => Promise<{ error?: string; id?: string }>, ir?: boolean) =>
    start(async () => {
      setError('');
      const r = await f();
      if (r.error) return setError(r.error);
      if (ir && r.id) router.push(`/anunciar/campanas/${r.id}`);
      router.refresh();
    });

  return (
    <div className="space-y-2">
      {(estado === 'activa' || estado === 'programada') && (
        <button type="button" className="btn-secundario h-11 w-full" disabled={pendiente} onClick={() => confirm('¿Pausar la campaña? Los días pausados no se devuelven ni se agregan al final.') && correr(() => pausarCampana(id))}>
          <Pause className="h-4 w-4" /> Pausar
        </button>
      )}
      {estado === 'pausada' && (
        <button type="button" className="btn-primario h-11 w-full" disabled={pendiente} onClick={() => correr(() => reanudarCampana(id))}>
          <Play className="h-4 w-4" /> Reanudar
        </button>
      )}
      {renovable && !abierto && (
        <button type="button" className="btn-acento h-11 w-full" onClick={() => setAbierto(true)}>
          <RefreshCw className="h-4 w-4" /> Renovar
        </button>
      )}
      {renovable && abierto && (
        <div className="tarjeta space-y-2 p-4 text-sm">
          <p className="font-bold text-violeta">Renovar con los mismos días</p>
          <label className="block"><span className="etiqueta-campo">Desde</span><input className="campo" type="date" min={hoy} value={desde} onChange={(e) => setDesde(e.target.value)} /></label>
          <label className="flex items-start gap-2 text-[13px]">
            <input type="checkbox" className="mt-1" checked={acepta} onChange={(e) => setAcepta(e.target.checked)} />
            <span>Acepto las <Link href="/anunciar/condiciones" target="_blank" className="font-bold text-violeta underline">condiciones de Pasamanos Ads</Link>.</span>
          </label>
          <button type="button" className="btn-primario h-11 w-full" disabled={pendiente} onClick={() => correr(() => renovarCampana(id, desde, acepta), true)}>
            {pendiente ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Reservar y pagar'}
          </button>
        </div>
      )}
      {error && <Aviso tipo="error">{error}</Aviso>}
    </div>
  );
}
