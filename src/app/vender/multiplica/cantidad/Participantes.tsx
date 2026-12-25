'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { Aviso } from '@/components/ui/Aviso';
import { gs } from '@/lib/format';
import { urlFoto } from '@/lib/storage';
import { participarMultiplica } from '../../actions';
import { textoTalle } from '@/lib/catalogo';

type Item = { id: string; titulo: string; talle: string; precio: number; foto: string; participa: boolean; conDescuento: boolean };

/** Qué prendas entran en Pasamanos Multiplica: todas, ninguna o una por una. */
export function Participantes({ prendas, acumula }: { prendas: Item[]; acumula: boolean }) {
  const [error, setError] = useState('');
  const [pendiente, start] = useTransition();
  const router = useRouter();
  const participan = prendas.filter((p) => p.participa).length;

  const cambiar = (ids: string[], valor: boolean) =>
    start(async () => {
      setError('');
      const r = await participarMultiplica(ids, valor);
      if (r.error) setError(r.error);
      router.refresh();
    });

  return (
    <section className="tarjeta p-4 md:p-5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-lg font-extrabold text-tinta">Prendas que participan</h2>
        <span className="text-[13px] font-bold text-carbon-500">
          {participan} de {prendas.length}
        </span>
      </div>
      <div className="mt-2 flex gap-2">
        <button type="button" className="btn-secundario h-11 flex-1 text-[13px]" disabled={pendiente} onClick={() => cambiar(prendas.map((p) => p.id), true)}>
          Todas
        </button>
        <button type="button" className="btn-secundario h-11 flex-1 text-[13px]" disabled={pendiente} onClick={() => cambiar(prendas.map((p) => p.id), false)}>
          Ninguna
        </button>
      </div>
      {error && (
        <div className="mt-3">
          <Aviso tipo="error">{error}</Aviso>
        </div>
      )}
      {!prendas.length ? (
        <p className="mt-3 text-sm text-carbon-500">No tenés prendas activas.</p>
      ) : (
        <ul className="mt-3 divide-y divide-carbon/5">
          {prendas.map((p) => (
            <li key={p.id}>
              <label className="flex cursor-pointer items-center gap-3 py-2.5">
                <img src={urlFoto(p.foto)} alt="" className="h-12 w-10 shrink-0 rounded-lg bg-lavanda object-cover" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold">{p.titulo}</span>
                  <span className="block text-[12px] text-carbon-500">
                    {textoTalle(p.talle)} · {gs(p.precio)}
                    {p.conDescuento && (acumula ? ' · con descuento propio' : ' · con descuento propio (no entra: no acumulás)')}
                  </span>
                </span>
                {pendiente ? (
                  <Loader2 className="h-5 w-5 animate-spin text-violeta" />
                ) : (
                  <input type="checkbox" className="h-5 w-5 accent-violeta" checked={p.participa} onChange={(e) => cambiar([p.id], e.target.checked)} />
                )}
              </label>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
