import type { AuthError } from '@supabase/supabase-js';

type ErrorAuth = Pick<AuthError, 'message' | 'status' | 'code'>;

const ESPERAR = 'Hay muchos intentos en este momento. Esperá unos minutos y volvé a probar.';
const SIN_CONEXION = 'No pudimos conectarnos. Volvé a probar en un momento.';

const esLimite = (e: ErrorAuth) => e.status === 429;
const esCaida = (e: ErrorAuth) => !e.status || e.status >= 500;

export function errorIngreso(e: ErrorAuth): string {
  if (e.code === 'email_not_confirmed' || e.message.includes('Email not confirmed')) {
    return 'Todavía no confirmaste tu email. Revisá tu bandeja de entrada y la carpeta de spam.';
  }
  if (esLimite(e)) return ESPERAR;
  if (esCaida(e)) return SIN_CONEXION;
  return 'Email o contraseña incorrectos.';
}

export function errorRegistro(e: ErrorAuth): { error: string; campo?: string; cuentaExiste?: boolean } {
  if (e.message.includes('registered')) return { error: 'Ya hay una cuenta con ese email.', campo: 'email', cuentaExiste: true };
  if (e.code === 'weak_password') return { error: 'Esa contraseña es muy fácil de adivinar. Probá con otra.', campo: 'password' };
  if (e.code === 'email_address_invalid' || e.code === 'validation_failed') return { error: 'Revisá tu email: no parece válido.', campo: 'email' };
  if (esLimite(e)) return { error: ESPERAR };
  if (esCaida(e)) return { error: SIN_CONEXION };
  return { error: 'No pudimos crear tu cuenta. Volvé a probar o escribinos por WhatsApp.' };
}
