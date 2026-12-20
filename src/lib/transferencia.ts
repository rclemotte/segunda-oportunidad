/**
 * Cuenta de Pasamanos para cobrar por transferencia (variables TRANSFERENCIA_* de Vercel).
 * El alias es el de SIPAP: TRANSFERENCIA_ALIAS (ej. el número de cédula) y TRANSFERENCIA_ALIAS_TIPO
 * (Cédula de identidad, RUC, Celular, Email). Si falta el tipo se asume cédula de identidad.
 */
export type CuentaTransferencia = {
  banco: string;
  titular: string;
  numero: string;
  documento: string;
  alias: string;
  aliasTipo: string;
};

export function cuentaTransferencia(): CuentaTransferencia {
  const alias = (process.env.TRANSFERENCIA_ALIAS ?? '').trim();
  return {
    banco: process.env.TRANSFERENCIA_BANCO ?? '',
    titular: process.env.TRANSFERENCIA_TITULAR ?? '',
    numero: process.env.TRANSFERENCIA_CUENTA ?? '',
    documento: process.env.TRANSFERENCIA_DOCUMENTO ?? '',
    alias,
    aliasTipo: alias ? (process.env.TRANSFERENCIA_ALIAS_TIPO ?? '').trim() || 'Cédula de identidad' : '',
  };
}

/** "Alias (Cédula de identidad)" */
export function etiquetaAlias(c: Pick<CuentaTransferencia, 'aliasTipo'>) {
  return c.aliasTipo ? `Alias (${c.aliasTipo})` : 'Alias';
}

/** Filas [etiqueta, valor] con datos cargados, el alias primero porque es lo más fácil para pagar. */
export function filasTransferencia(): [string, string][] {
  const c = cuentaTransferencia();
  const filas: [string, string][] = [
    [etiquetaAlias(c), c.alias],
    ['Banco', c.banco],
    ['Titular', c.titular],
    ['Cuenta', c.numero],
    ['CI / RUC', c.documento],
  ];
  return filas.filter(([, v]) => v);
}
