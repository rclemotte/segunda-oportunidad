// Compara el titular de la cuenta de cobro con los datos de la cédula del vendedor.
// La gente suele cargar el titular abreviado ("Maxima Rodriguez" por
// "Maxima Rocio Rodriguez Vielman"), así que no exigimos que sea idéntico:
// alcanza con que todas las palabras de uno estén en el otro (mínimo 2 palabras),
// sin importar mayúsculas ni tildes.

function palabras(nombre: string | null | undefined): string[] {
  return (nombre ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

function soloDigitos(ci: string | null | undefined): string {
  return (ci ?? '').replace(/\D/g, '');
}

export function nombresCompatibles(nombreCedula: string | null | undefined, titular: string | null | undefined): boolean {
  const a = palabras(nombreCedula);
  const b = palabras(titular);
  if (!a.length || !b.length) return false;
  const [corto, largo] = a.length <= b.length ? [a, b] : [b, a];
  if (corto.length < 2 && corto.length !== largo.length) return false;
  const disponibles = [...largo];
  return corto.every((p) => {
    const i = disponibles.indexOf(p);
    if (i < 0) return false;
    disponibles.splice(i, 1);
    return true;
  });
}

export function cedulasIguales(ciVendedor: string | null | undefined, ciTitular: string | null | undefined): boolean {
  const a = soloDigitos(ciVendedor);
  return !!a && a === soloDigitos(ciTitular);
}

/** Aviso para el admin, o null si el titular es la misma persona. */
export function avisoTitular(
  vendedor: { nombre_completo: string; ci_numero: string } | null | undefined,
  cuenta: { titular: string; ci_titular: string } | null | undefined,
): string | null {
  if (!cuenta) return null;
  if (!vendedor) return 'Ojo: faltan los datos de la cédula para comparar con el titular.';
  const nombreOk = nombresCompatibles(vendedor.nombre_completo, cuenta.titular);
  const ciOk = cedulasIguales(vendedor.ci_numero, cuenta.ci_titular);
  if (nombreOk && ciOk) return null;
  if (nombreOk) return 'Ojo: la cédula del titular de la cuenta no es la del vendedor.';
  if (ciOk) return 'Ojo: la cédula del titular es la misma, pero el nombre no coincide con el de la cédula. Revisá que esté bien escrito.';
  return 'Ojo: el titular de la cuenta no coincide con el nombre ni con la cédula del vendedor.';
}
