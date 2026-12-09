'use client';
import { clienteFalso } from './fake';
export function crearClienteNavegador(): any {
  const m = typeof document !== 'undefined' ? document.cookie.match(/demo=(\w+)/) : null;
  return clienteFalso(m ? m[1] : '');
}
