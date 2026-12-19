'use client';

import { crearClienteNavegador } from '@/lib/supabase/client';

/** Pasos del embudo de compra que manda el navegador (0082). Compra y pago aprobado salen de la base. */
export type PasoEmbudo = 'visita' | 'ficha' | 'carrito' | 'checkout' | 'formulario';

const CLAVE_ID = 'pm-visitante';

function hoyPy(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Asuncion', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

/** Identificador al azar de este navegador (no identifica a nadie). */
function visitante(): string | null {
  try {
    let id = localStorage.getItem(CLAVE_ID);
    if (!id || !/^[A-Za-z0-9_-]{8,40}$/.test(id)) {
      id = (crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`).replace(/[^A-Za-z0-9_-]/g, '');
      localStorage.setItem(CLAVE_ID, id);
    }
    return id;
  } catch {
    return null;
  }
}

/** Marca que esta persona llegó a un paso hoy. Se manda una sola vez por paso y día. */
export function marcarEmbudo(paso: PasoEmbudo) {
  if (typeof window === 'undefined') return;
  const id = visitante();
  if (!id) return;
  const clave = `pm-embudo-${paso}`;
  const hoy = hoyPy();
  try {
    if (localStorage.getItem(clave) === hoy) return;
    localStorage.setItem(clave, hoy);
  } catch {
    return;
  }
  crearClienteNavegador()
    .rpc('embudo_registrar', { p_visitante: id, p_paso: paso })
    .then(
      () => {},
      () => {},
    );
}
