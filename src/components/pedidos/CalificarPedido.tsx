'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, Star } from 'lucide-react';
import { crearClienteNavegador } from '@/lib/supabase/client';
import { Aviso } from '@/components/ui/Aviso';

/**
 * Calificar al vendedor cuando llegó el pedido (0073). La calificación sale en la ficha y en la tienda.
 * Se puede cambiar hasta 60 días después de la entrega.
 */
export function CalificarPedido({ pedidoId, alias, inicial }: { pedidoId: string; alias: string; inicial: { estrellas: number; texto: string | null } | null }) {
  const [estrellas, setEstrellas] = useState(inicial?.estrellas ?? 0);
  const [encima, setEncima] = useState(0);
  const [texto, setTexto] = useState(inicial?.texto ?? '');
  const [editando, setEditando] = useState(!inicial);
  const [error, setError] = useState('');
  const [pendiente, start] = useTransition();
  const router = useRouter();

  const guardar = () =>
    start(async () => {
      setError('');
      const { error: e } = await crearClienteNavegador().rpc('resenar_pedido', { p_pedido: pedidoId, p_estrellas: estrellas, p_texto: texto });
      if (e) return setError(/resenar_pedido|schema cache/.test(e.message) ? 'Todavía no se puede calificar. Probá más tarde.' : e.message);
      setEditando(false);
      router.refresh();
    });

  const fila = (valor: number, chico = false) => (
    <span className="flex gap-1" onMouseLeave={() => setEncima(0)}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          disabled={!editando}
          onClick={() => setEstrellas(n)}
          onMouseEnter={() => editando && setEncima(n)}
          aria-label={`${n} estrella${n > 1 ? 's' : ''}`}
          className="disabled:cursor-default"
        >
          <Star className={`${chico ? 'h-5 w-5' : 'h-8 w-8'} ${n <= valor ? 'fill-amber-400 text-amber-400' : 'text-carbon-300'}`} />
        </button>
      ))}
    </span>
  );

  if (!editando && inicial)
    return (
      <div className="mt-3 flex items-center justify-between gap-3 rounded-2xl bg-fondo px-4 py-3">
        <div>
          <p className="text-[12px] font-bold text-carbon-500">Tu calificación a {alias}</p>
          {fila(inicial.estrellas, true)}
          {inicial.texto && <p className="mt-1 text-[13px] text-tinta">“{inicial.texto}”</p>}
        </div>
        <button type="button" onClick={() => setEditando(true)} className="text-[13px] font-bold text-violeta underline">
          Cambiar
        </button>
      </div>
    );

  return (
    <div className="mt-3 space-y-3 rounded-2xl border border-violeta-100 bg-violeta-50 p-4">
      <p className="font-extrabold text-tinta">¿Cómo te fue con {alias}?</p>
      {fila(encima || estrellas)}
      <textarea
        className="campo min-h-[70px] resize-none bg-white"
        maxLength={300}
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        placeholder="Contale a otros compradores (opcional): ¿llegó como en las fotos?, ¿respondió rápido?"
      />
      {error && <Aviso tipo="error">{error}</Aviso>}
      <button type="button" onClick={guardar} disabled={!estrellas || pendiente} className="btn-primario h-11 w-full">
        {pendiente && <Loader2 className="h-4 w-4 animate-spin" />} {inicial ? 'Guardar cambios' : 'Calificar'}
      </button>
    </div>
  );
}
