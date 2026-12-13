/**
 * Pasarela de pago enchufable (0057). Hoy solo funciona la transferencia con comprobante.
 * Bancard queda preparada pero APAGADA: no hay contrato ni credenciales. Cuando existan, se cargan como variables
 * de entorno del servidor (nunca en el código ni en la base) y se implementan estos métodos con la documentación
 * oficial que entregue Bancard. Pasamanos nunca recibe ni guarda números de tarjeta, códigos de seguridad ni
 * claves: el comprador los carga en el formulario de la procesadora.
 */

export type ResultadoInicio =
  | { tipo: 'manual'; instrucciones: string }
  | { tipo: 'redireccion'; url: string; referencia: string };

/** Aviso (webhook) de la procesadora ya verificado. Solo ids y estados, nunca datos de tarjeta. */
export type AvisoPasarela = {
  evento: string;              // id único del aviso (idempotencia)
  referencia: string;          // id de la transacción en la procesadora
  estado: string;              // uno de ESTADOS_PAGO
  monto_gs?: number;
  cuotas?: number;
};

export interface Pasarela {
  codigo: 'transferencia' | 'bancard';
  nombre: string;
  /** true si tiene lo necesario para operar (credenciales reales en el servidor) */
  configurada(): boolean;
  iniciarCobro(d: { pago_id: string; monto_gs: number; cuotas: number; descripcion: string; volver_a: string }): Promise<ResultadoInicio>;
  verificarAviso(req: Request): Promise<AvisoPasarela>;
  reembolsar(d: { referencia: string; monto_gs: number }): Promise<void>;
}

export class PasarelaNoDisponible extends Error {
  constructor(nombre: string) {
    super(`${nombre} no está habilitada: falta el convenio y las credenciales.`);
  }
}

const transferencia: Pasarela = {
  codigo: 'transferencia',
  nombre: 'Transferencia bancaria',
  configurada: () => true,
  async iniciarCobro() {
    return { tipo: 'manual', instrucciones: 'Transferí a la cuenta indicada y subí el comprobante. El admin lo verifica en el banco.' };
  },
  async verificarAviso() {
    throw new Error('La transferencia no envía avisos automáticos');
  },
  async reembolsar() {
    // Se devuelve a mano por transferencia y se registra en Admin → Cobros.
  },
};

const bancard: Pasarela = {
  codigo: 'bancard',
  nombre: 'Bancard',
  configurada: () => Boolean(process.env.BANCARD_PUBLIC_KEY && process.env.BANCARD_PRIVATE_KEY),
  async iniciarCobro() {
    // Por implementar con la documentación oficial de Bancard cuando haya convenio.
    throw new PasarelaNoDisponible('Bancard');
  },
  async verificarAviso() {
    // Por implementar: verificar la firma del aviso con la clave privada del comercio antes de confiar en él.
    throw new PasarelaNoDisponible('Bancard');
  },
  async reembolsar() {
    throw new PasarelaNoDisponible('Bancard');
  },
};

export const PASARELAS: Record<string, Pasarela> = { transferencia, bancard };

/** Estado para mostrar en el admin */
export function estadoPasarelas(tarjetaActiva: boolean) {
  return Object.values(PASARELAS).map((p) => ({
    codigo: p.codigo,
    nombre: p.nombre,
    configurada: p.configurada(),
    activa: p.codigo === 'transferencia' ? true : tarjetaActiva && p.configurada(),
  }));
}
