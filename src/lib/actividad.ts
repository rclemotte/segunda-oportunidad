'use client';

import { crearClienteNavegador } from '@/lib/supabase/client';

// Actividad por persona con sesión iniciada (0092), para Admin → Usuarios → Más activos.
// Visita = volver a usar la web después de 30 minutos sin actividad. Ficha = abrir una prenda
// (la misma prenda cuenta una vez cada 30 minutos). Sin sesión no se manda nada.

const MEDIA_HORA = 30 * 60 * 1000;

function yaContado(clave: string): boolean {
  try {
    const antes = Number(localStorage.getItem(clave) || 0);
    const ahora = Date.now();
    localStorage.setItem(clave, String(ahora));
    return ahora - antes < MEDIA_HORA;
  } catch {
    return true;
  }
}

export async function marcarActividad(tipo: 'visita' | 'ficha', prendaId?: string) {
  if (typeof window === 'undefined') return;
  const supabase = crearClienteNavegador();
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session) return;
  // La visita se renueva con cada página que abre: cuenta otra solo tras 30 min sin usar la web
  if (yaContado(tipo === 'visita' ? 'pm-act-visita' : `pm-act-ficha-${prendaId ?? ''}`)) return;
  supabase.rpc('registrar_actividad', { p_tipo: tipo }).then(
    () => {},
    () => {},
  );
}
