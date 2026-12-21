'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { GENEROS, ORIGEN_GENERO } from '@/lib/genero';
import { estimarGeneros, guardarGenero } from '../actions';

/** Género editable por el admin (0091). Lo que eligió la persona se marca "lo eligió". */
export function GeneroAdmin({ perfilId, genero, origen }: { perfilId: string; genero: string | null; origen: string | null }) {
  const [valor, setValor] = useState(genero ?? '');
  const [guardado, setGuardado] = useState({ genero: genero ?? '', origen });
  const [pendiente, start] = useTransition();
  const router = useRouter();
  const tono = guardado.origen === 'estimado' ? 'text-alerta' : guardado.origen === 'declarado' ? 'text-ok' : 'text-carbon-500';
  return (
    <span className="flex flex-wrap items-center gap-2">
      <select className="campo h-9 w-44 px-2 text-sm" value={valor} onChange={(e) => setValor(e.target.value)} aria-label="Género">
        <option value="">Sin dato</option>
        {GENEROS.map((g) => (
          <option key={g.valor} value={g.valor}>{g.nombre}</option>
        ))}
      </select>
      {valor !== guardado.genero || (guardado.origen === 'estimado' && valor) ? (
        <button
          type="button"
          className="btn-primario h-9 px-3 text-[13px]"
          disabled={pendiente}
          onClick={() =>
            start(async () => {
              if (guardado.origen === 'declarado' && !confirm('Este género lo eligió la persona. ¿Cambiarlo igual?')) return;
              const r = await guardarGenero(perfilId, valor);
              if (r?.error) return alert(r.error);
              setGuardado({ genero: valor, origen: valor ? 'admin' : null });
              router.refresh();
            })
          }
        >
          {pendiente ? 'Guardando…' : valor === guardado.genero ? 'Confirmar' : 'Guardar'}
        </button>
      ) : null}
      {guardado.origen && <span className={`text-[12px] font-bold ${tono}`}>{ORIGEN_GENERO[guardado.origen] ?? guardado.origen}</span>}
    </span>
  );
}

/** Botón que estima por el nombre a quien no tiene género (no toca lo declarado ni lo cargado por admin). */
export function BotonEstimar() {
  const [pendiente, start] = useTransition();
  const router = useRouter();
  return (
    <button
      type="button"
      className="btn-secundario h-10 px-4 text-sm"
      disabled={pendiente}
      onClick={() => {
        if (!confirm('¿Estimar el género por el primer nombre a quienes no tienen dato? No cambia lo que eligió cada persona ni lo que cargaste a mano.')) return;
        start(async () => {
          const r = await estimarGeneros();
          if ('error' in r && r.error) return alert(r.error);
          alert(`Listo: se estimaron ${'cambiados' in r ? r.cambiados : 0} perfiles.`);
          router.refresh();
        });
      }}
    >
      {pendiente ? 'Estimando…' : 'Estimar género por el nombre'}
    </button>
  );
}
