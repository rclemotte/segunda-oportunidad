// Fecha de nacimiento (0090): opcional en el registro y en Mi cuenta, obligatoria para vendedores.
// La base rechaza fechas futuras o de menos de 13 años (trigger perfiles_fecha_nacimiento).

export const EDAD_MINIMA = 13;

/** Límites para <input type="date"> (AAAA-MM-DD) */
export function limitesFecha(): { min: string; max: string } {
  const hoy = new Date();
  const max = new Date(Date.UTC(hoy.getUTCFullYear() - EDAD_MINIMA, hoy.getUTCMonth(), hoy.getUTCDate()));
  return { min: '1900-01-01', max: max.toISOString().slice(0, 10) };
}

/** Devuelve la fecha limpia (AAAA-MM-DD), null si vino vacía, o 'invalida'. */
export function limpiarFechaNacimiento(v: unknown): string | null | 'invalida' {
  const s = String(v ?? '').trim();
  if (!s) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return 'invalida';
  const f = new Date(`${s}T00:00:00Z`);
  if (Number.isNaN(f.getTime()) || f.toISOString().slice(0, 10) !== s) return 'invalida';
  const { min, max } = limitesFecha();
  if (s < min || s > max) return 'invalida';
  return s;
}

export function edad(fecha: string | null | undefined): number | null {
  if (!fecha) return null;
  const [a, m, d] = fecha.slice(0, 10).split('-').map(Number);
  const hoy = new Date();
  let e = hoy.getFullYear() - a;
  if (hoy.getMonth() + 1 < m || (hoy.getMonth() + 1 === m && hoy.getDate() < d)) e--;
  return e;
}

export const RANGOS_EDAD = [
  { clave: 'menos_18', nombre: 'Menos de 18' },
  { clave: '18_24', nombre: '18 a 24' },
  { clave: '25_34', nombre: '25 a 34' },
  { clave: '35_44', nombre: '35 a 44' },
  { clave: '45_54', nombre: '45 a 54' },
  { clave: '55_mas', nombre: '55 o más' },
] as const;
