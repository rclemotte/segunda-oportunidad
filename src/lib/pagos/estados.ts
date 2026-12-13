/** Estados del dinero de un cobro (0057). Solo "acreditado" y "conciliado" son plata disponible. */
type Tono = 'gris' | 'alerta' | 'error' | 'ok' | 'violeta' | 'lima';

export const ESTADOS_PAGO: Record<string, { nombre: string; tono: Tono; ayuda: string }> = {
  iniciado: { nombre: 'Pago iniciado', tono: 'gris', ayuda: 'El comprador empezó a pagar.' },
  autorizado: { nombre: 'Autorizado', tono: 'violeta', ayuda: 'El banco aprobó la tarjeta. Todavía no es plata disponible.' },
  rechazado: { nombre: 'Rechazado', tono: 'error', ayuda: 'El banco o la procesadora no aprobó el pago.' },
  confirmado: { nombre: 'Confirmado', tono: 'violeta', ayuda: 'La procesadora confirmó la transacción.' },
  pendiente_acreditacion: { nombre: 'Pendiente de acreditación', tono: 'alerta', ayuda: 'Esperando que la plata llegue a la cuenta.' },
  acreditado: { nombre: 'Acreditado', tono: 'lima', ayuda: 'La plata está en la cuenta.' },
  conciliado: { nombre: 'Conciliado', tono: 'ok', ayuda: 'Acreditado y verificado contra el extracto.' },
  revertido: { nombre: 'Revertido', tono: 'gris', ayuda: 'La operación se anuló antes de acreditarse.' },
  reembolso_parcial: { nombre: 'Reembolso parcial', tono: 'alerta', ayuda: 'Se devolvió una parte al comprador.' },
  reembolso_total: { nombre: 'Reembolso total', tono: 'gris', ayuda: 'Se devolvió todo al comprador.' },
  contracargo: { nombre: 'Contracargo', tono: 'error', ayuda: 'El comprador desconoció el pago ante su banco.' },
  bloqueado: { nombre: 'Bloqueado por revisión', tono: 'error', ayuda: 'Hay una diferencia: no se libera hasta revisarlo.' },
};

export const MEDIOS_PAGO: Record<string, string> = {
  transferencia: 'Transferencia',
  credito: 'Tarjeta de crédito',
  debito: 'Tarjeta de débito',
  qr: 'QR',
  contra_entrega: 'Contra entrega',
};

export const CONCEPTOS_FONDOS: Record<string, { nombre: string; tercero: boolean }> = {
  vendedor: { nombre: 'Vendedores', tercero: true },
  proveedor: { nombre: 'Proveedores mayoristas', tercero: true },
  transportadora: { nombre: 'Transportadoras', tercero: true },
  costo_cobro: { nombre: 'Costo de cobro (procesadora)', tercero: true },
  impuestos: { nombre: 'Impuestos estimados', tercero: true },
  reserva: { nombre: 'Reserva de contingencias', tercero: false },
  ingreso_propio: { nombre: 'Ingreso propio disponible', tercero: false },
};

/** Cambios que el admin puede hacer a mano desde cada estado (los demás llegan de la pasarela) */
export const ACCIONES_ADMIN: Record<string, { estado: string; texto: string; pide?: 'motivo' | 'monto' }[]> = {
  autorizado: [{ estado: 'confirmado', texto: 'Confirmado' }, { estado: 'revertido', texto: 'Revertido', pide: 'motivo' }],
  confirmado: [{ estado: 'pendiente_acreditacion', texto: 'Pendiente de acreditación' }, { estado: 'acreditado', texto: 'Acreditado' }],
  pendiente_acreditacion: [{ estado: 'acreditado', texto: 'Acreditado' }, { estado: 'bloqueado', texto: 'Bloquear', pide: 'motivo' }],
  acreditado: [
    { estado: 'conciliado', texto: 'Conciliado' },
    { estado: 'bloqueado', texto: 'Bloquear', pide: 'motivo' },
    { estado: 'reembolso_parcial', texto: 'Reembolso parcial', pide: 'monto' },
    { estado: 'reembolso_total', texto: 'Reembolso total', pide: 'motivo' },
    { estado: 'contracargo', texto: 'Contracargo', pide: 'motivo' },
  ],
  conciliado: [
    { estado: 'bloqueado', texto: 'Bloquear', pide: 'motivo' },
    { estado: 'reembolso_parcial', texto: 'Reembolso parcial', pide: 'monto' },
    { estado: 'reembolso_total', texto: 'Reembolso total', pide: 'motivo' },
    { estado: 'contracargo', texto: 'Contracargo', pide: 'motivo' },
  ],
  bloqueado: [{ estado: 'desbloquear', texto: 'Desbloquear', pide: 'motivo' }, { estado: 'reembolso_total', texto: 'Reembolso total', pide: 'motivo' }],
  reembolso_parcial: [
    { estado: 'reembolso_parcial', texto: 'Otro reembolso parcial', pide: 'monto' },
    { estado: 'reembolso_total', texto: 'Reembolso total', pide: 'motivo' },
    { estado: 'contracargo', texto: 'Contracargo', pide: 'motivo' },
  ],
};
