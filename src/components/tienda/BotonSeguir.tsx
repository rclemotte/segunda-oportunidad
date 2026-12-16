'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Check, Loader2, UserPlus } from 'lucide-react';
import { crearClienteNavegador } from '@/lib/supabase/client';

/**
 * SEGUIR / SIGUIENDO (0074). Quien sigue una tienda recibe un aviso cuando sube productos o historias nuevas
 * (uno por día como mucho).
 */
export function BotonSeguir({
  vendedorId,
  siguiendo: inicial,
  usuarioId,
  volver,
  className = '',
}: {
  vendedorId: string;
  siguiendo: boolean;
  usuarioId: string | null;
  volver: string;
  className?: string;
}) {
  const [siguiendo, setSiguiendo] = useState(inicial);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState('');

  const base = `btn h-11 w-full font-extrabold ${className}`;
  if (!usuarioId)
    return (
      <Link href={`/ingresar?next=${encodeURIComponent(volver)}`} className={`${base} bg-violeta text-white`}>
        <UserPlus className="h-4 w-4" /> Seguir
      </Link>
    );

  async function cambiar() {
    setCargando(true);
    setError('');
    const supabase = crearClienteNavegador();
    const { error: e } = siguiendo
      ? await supabase.from('tienda_seguidores').delete().eq('vendedor_id', vendedorId).eq('usuario_id', usuarioId!)
      : await supabase.from('tienda_seguidores').insert({ vendedor_id: vendedorId, usuario_id: usuarioId });
    setCargando(false);
    if (e && !/duplicate/.test(e.message)) return setError('No se pudo. Probá de nuevo.');
    setSiguiendo(!siguiendo);
  }

  return (
    <button
      type="button"
      onClick={cambiar}
      disabled={cargando}
      title={error || (siguiendo ? 'Dejar de seguir' : 'Te avisamos cuando suba cosas nuevas')}
      className={`${base} ${siguiendo ? 'border-[1.5px] border-violeta bg-violeta-50 text-violeta' : 'bg-violeta text-white'}`}
    >
      {cargando ? <Loader2 className="h-4 w-4 animate-spin" /> : siguiendo ? <Check className="h-4 w-4" /> : <UserPlus className="h-4 w-4" />}
      {siguiendo ? 'Siguiendo' : 'Seguir'}
    </button>
  );
}
