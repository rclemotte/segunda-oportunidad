'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Loader2, MessageCircle } from 'lucide-react';
import { crearClienteNavegador } from '@/lib/supabase/client';

/** "Preguntar al vendedor" (0086): abre (o retoma) la consulta privada del comprador por esta prenda. */
export function BotonPreguntar({ prendaId, logueado }: { prendaId: string; logueado: boolean }) {
  const router = useRouter();
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState('');

  if (!logueado)
    return (
      <Link href={`/ingresar?next=${encodeURIComponent(`/prenda/${prendaId}`)}`} className="btn-secundario w-full">
        <MessageCircle className="h-4 w-4" /> Preguntar al vendedor
      </Link>
    );

  async function abrir() {
    setCargando(true);
    setError('');
    const { data, error: e } = await crearClienteNavegador().rpc('consulta_abrir', { p_prenda: prendaId });
    if (e || !data) {
      setError(e?.message ?? 'No se pudo abrir el chat');
      setCargando(false);
      return;
    }
    router.push(`/mensajes/${data}`);
  }

  return (
    <div>
      <button type="button" onClick={abrir} disabled={cargando} className="btn-secundario w-full">
        {cargando ? <Loader2 className="h-4 w-4 animate-spin" /> : <MessageCircle className="h-4 w-4" />} Preguntar al vendedor
      </button>
      {error && <p className="mt-1 text-center text-[13px] text-error">{error}</p>}
    </div>
  );
}
