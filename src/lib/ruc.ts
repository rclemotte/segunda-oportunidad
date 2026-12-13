// RUC de Paraguay (DNIT/SET): número base + dígito verificador, módulo 11.
// De derecha a izquierda, cada dígito por 2, 3, 4… (hasta 11 y vuelve a 2); resto = suma % 11; DV = resto > 1 ? 11 − resto : 0.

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

/** Normaliza "4914251 - 8", "4.914.251-8" o "49142518" (sin guion: el último dígito es el DV). Devuelve "4914251-8" o null. */
export function normalizarRuc(texto: string): string | null {
  const limpio = texto.replace(/[\s.]/g, '');
  const m = limpio.match(/^(\d{5,9})-?(\d)$/);
  return m ? `${m[1]}-${m[2]}` : null;
}

export type ResultadoRuc = { ok: true; ruc: string } | { ok: false; error: string };

/** Valida formato y dígito verificador. */
export function validarRuc(texto: string): ResultadoRuc {
  const ruc = normalizarRuc(texto);
  if (!ruc) return { ok: false, error: 'Escribí el RUC con su dígito verificador, por ejemplo 1234567-8.' };
  const [base, dv] = ruc.split('-');
  if (dvRuc(base) !== Number(dv)) return { ok: false, error: 'El dígito verificador no coincide con el número de RUC. Revisalo en tu constancia de RUC.' };
  return { ok: true, ruc };
}
