/** Número de cédula (0097): solo números, de 5 a 9 cifras. Devuelve null si no es válido. */
export function limpiarCedula(v: unknown): string | null {
  const d = String(v ?? '').replace(/\D/g, '');
  return /^\d{5,9}$/.test(d) ? d : null;
}

/** 4567890 → 4.567.890 */
export function formatearCedula(v: string | null | undefined): string {
  return v ? v.replace(/\B(?=(\d{3})+(?!\d))/g, '.') : '';
}
