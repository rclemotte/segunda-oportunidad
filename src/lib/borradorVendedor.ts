/**
 * Borrador del alta de vendedor, guardado en el navegador de la persona. Solo los datos de la tienda y del retiro:
 * nunca la cédula, las fotos ni la cuenta de cobro. Vence a los 7 días.
 */
const CAMPOS = [
  'alias', 'ciudad', 'departamento', 'whatsapp', 'direccionRetiro', 'referenciaRetiro', 'ubicacionRetiro', 'barrioRetiro', 'numeroRetiro',
  'horariosRetiro', 'instruccionesRetiro', 'latRetiro', 'lngRetiro',
] as const;
type Campo = (typeof CAMPOS)[number];
const DIAS_7 = 7 * 24 * 60 * 60 * 1000;
const clave = (usuarioId: string) => `pm-alta-vendedor-${usuarioId}`;

export function guardarBorrador(usuarioId: string, d: Record<Campo, string | number | null>) {
  try {
    localStorage.setItem(clave(usuarioId), JSON.stringify({ en: Date.now(), d: Object.fromEntries(CAMPOS.map((c) => [c, d[c]])) }));
  } catch {
    /* navegador sin espacio o en modo privado: sigue sin borrador */
  }
}

/** Solo los campos con algo escrito, para no pisar lo que ya viene del perfil */
export function leerBorrador(usuarioId: string): Record<string, string | number> | null {
  try {
    const b = JSON.parse(localStorage.getItem(clave(usuarioId)) ?? 'null');
    if (!b?.d || Date.now() - b.en > DIAS_7) {
      borrarBorrador(usuarioId);
      return null;
    }
    return Object.fromEntries(CAMPOS.filter((c) => b.d[c] !== '' && b.d[c] != null).map((c) => [c, b.d[c]]));
  } catch {
    return null;
  }
}

export function borrarBorrador(usuarioId: string) {
  try {
    localStorage.removeItem(clave(usuarioId));
  } catch {
    /* nada que borrar */
  }
}
