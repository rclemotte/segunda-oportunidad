// RUC de Paraguay (DNIT/SET): número base + dígito verificador, módulo 11.
// De derecha a izquierda, cada dígito por 2, 3, 4… (hasta 11 y vuelve a 2); resto = suma % 11; DV = resto > 1 ? 11 − resto : 0.
// También se acepta la cédula sola (sin guion): mucha gente vende como persona física sin RUC.

/** Dígito verificador de la base de un RUC (solo dígitos). */
export function dvRuc(base: string): number {
  let k = 2;
  let total = 0;
  for (let i = base.length - 1; i >= 0; i--) {
    if (k > 11) k = 2;
    total += Number(base[i]) * k;
    k++;
  }
  const resto = total % 11;
  return resto > 1 ? 11 - resto : 0;
}

export type ResultadoDocumento =
  | { ok: true; valor: string; tipo: 'ruc' | 'cedula'; aviso?: string }
  | { ok: false; error: string };

/**
 * Valida "RUC o cédula": "4914251-8" (RUC) o "4914251" (cédula).
 * Si el dígito verificador del RUC no coincide se acepta igual con un `aviso` (decisión de Riccardo: avisar, no bloquear).
 * Ignora espacios y puntos ("4.914.251 - 8").
 */
export function validarRucOCedula(texto: string): ResultadoDocumento {
  const limpio = texto.replace(/[\s.]/g, '');
  if (!limpio) return { ok: false, error: 'Escribí tu RUC o tu número de cédula.' };
  const cedula = limpio.match(/^\d{5,9}$/);
  if (cedula) return { ok: true, valor: limpio, tipo: 'cedula' };
  const ruc = limpio.match(/^(\d{5,9})-(\d)$/);
  if (!ruc) return { ok: false, error: 'Escribí el RUC con guion (ejemplo 1234567-8) o la cédula sola, solo números.' };
  const valor = `${ruc[1]}-${ruc[2]}`;
  if (dvRuc(ruc[1]) !== Number(ruc[2])) {
    return { ok: true, valor, tipo: 'ruc', aviso: 'Ojo: el dígito después del guion no coincide con el número de RUC. Revisalo en tu constancia; si está bien, podés seguir igual.' };
  }
  return { ok: true, valor, tipo: 'ruc' };
}

/** true si es un RUC con guion cuyo dígito verificador no coincide (para marcarlo en el admin). */
export function rucDudoso(valor: string | null | undefined): boolean {
  const m = (valor ?? '').match(/^(\d{5,9})-(\d)$/);
  return !!m && dvRuc(m[1]) !== Number(m[2]);
}
