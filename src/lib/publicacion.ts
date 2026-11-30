// Las publicaciones vencen a los 7 días y el vendedor las republica.
// Mismas reglas que supabase/migrations/0005_vencimiento_publicaciones.sql
export const DIAS_PUBLICACION = 7;
/** Se puede republicar cuando faltan estos días o menos */
export const DIAS_AVISO_REPUBLICAR = 2;

const DIA = 24 * 60 * 60 * 1000;

/** Fecha desde la cual una publicación hecha antes ya está vencida */
export function limiteVigencia(): string {
  return new Date(Date.now() - DIAS_PUBLICACION * DIA).toISOString();
}

/** Milisegundos que le quedan a la publicación (negativo si ya venció) */
export function restante(publicadaEn: string): number {
  return new Date(publicadaEn).getTime() + DIAS_PUBLICACION * DIA - Date.now();
}

export function estaVencida(publicadaEn: string): boolean {
  return restante(publicadaEn) <= 0;
}

export function puedeRepublicar(publicadaEn: string): boolean {
  return restante(publicadaEn) <= DIAS_AVISO_REPUBLICAR * DIA;
}

export function textoVencimiento(publicadaEn: string): string {
  const ms = restante(publicadaEn);
  if (ms <= 0) return 'Venció · republicala para que se vea';
  const h = Math.ceil(ms / (60 * 60 * 1000));
  if (h < 24) return `Vence en ${h} h`;
  const d = Math.ceil(ms / DIA);
  return d === 1 ? 'Vence mañana' : `Vence en ${d} días`;
}
