// Género (0091): opcional al registrarse y en Mi cuenta. El admin lo revisa en Admin → Usuarios.
// genero_origen: 'declarado' (lo eligió la persona, siempre gana), 'admin' o 'estimado' (por el nombre).

export const GENEROS = [
  { valor: 'mujer', nombre: 'Mujer' },
  { valor: 'hombre', nombre: 'Hombre' },
  { valor: 'otro', nombre: 'Otro' },
  { valor: 'no_decir', nombre: 'Prefiero no decir' },
] as const;
export type Genero = (typeof GENEROS)[number]['valor'];

export const ORIGEN_GENERO: Record<string, string> = { declarado: 'lo eligió', admin: 'cargado por admin', estimado: 'estimado por el nombre' };

export function limpiarGenero(v: unknown): Genero | null {
  const s = String(v ?? '');
  return GENEROS.some((g) => g.valor === s) ? (s as Genero) : null;
}

export function nombreGenero(v: string | null | undefined): string {
  return GENEROS.find((g) => g.valor === v)?.nombre ?? 'Sin dato';
}
