// Las publicaciones vencen según el plan (Ocasional 7 días, Habitual y Profesional 15) y el
// vendedor las republica. Mismas reglas que supabase/migrations/0019_planes_ocasional_habitual_profesional.sql
export const DIAS_PUBLICACION = 7;
/** Se puede republicar cuando faltan estos días o menos */
export const DIAS_AVISO_REPUBLICAR = 2;

const DIA = 24 * 60 * 60 * 1000;

/** Milisegundos que le quedan a la publicación (negativo si ya venció) */
export function restante(publicadaEn: string, dias = DIAS_PUBLICACION): number {
  return new Date(publicadaEn).getTime() + dias * DIA - Date.now();
}

export function estaVencida(publicadaEn: string, dias = DIAS_PUBLICACION): boolean {
  return restante(publicadaEn, dias) <= 0;
}

export function puedeRepublicar(publicadaEn: string, dias = DIAS_PUBLICACION): boolean {
  return restante(publicadaEn, dias) <= DIAS_AVISO_REPUBLICAR * DIA;
}

export function textoVencimiento(publicadaEn: string, dias = DIAS_PUBLICACION): string {
  const ms = restante(publicadaEn, dias);
  if (ms <= 0) return 'Venció · republicala para que se vea';
  const h = Math.ceil(ms / (60 * 60 * 1000));
  if (h < 24) return `Vence en ${h} h`;
  const d = Math.ceil(ms / DIA);
  return d === 1 ? 'Vence mañana' : `Vence en ${d} días`;
}
