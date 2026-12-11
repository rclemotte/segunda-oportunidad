// Confirmación alternativa de entrega (0037). Tipos y textos compartidos.

export type Entrega = {
  pedido_id: string;
  estado: 'informada' | 'pendiente' | 'escalada' | 'revision' | 'reclamo' | 'liberada' | 'cancelada';
  informada_en: string | null;
  viaje_id: string | null;
  enlace: string | null;
  entregado_declarado_en: string | null;
  nota: string | null;
  archivos: string[];
  evidencia_verificada: boolean;
  verificada_en: string | null;
  verificada_nota: string | null;
  respuesta: 'recibido' | 'revisar' | 'no_recibido' | 'problema' | null;
  respuesta_en: string | null;
  respuesta_nota: string | null;
  acreditada_en: string | null;
  acreditada_por: 'codigo' | 'comprador' | 'evidencia' | 'logistica' | 'admin' | null;
  revision_hasta: string | null;
  recordatorios: number;
  ultimo_recordatorio_en: string | null;
  escalada_en: string | null;
  liberada_en: string | null;
  motivo: string | null;
};

export type EventoEntrega = { creado_en: string; actor_rol: string; tipo: string; detalle: Record<string, unknown> };

export const ESTADOS_ENTREGA: Record<Entrega['estado'], { nombre: string; tono: 'ok' | 'alerta' | 'error' | 'violeta' | 'gris' }> = {
  informada: { nombre: 'Esperando al comprador', tono: 'alerta' },
  pendiente: { nombre: 'Pendiente de validar', tono: 'alerta' },
  escalada: { nombre: 'Escalada al admin', tono: 'error' },
  revision: { nombre: 'En revisión del comprador', tono: 'violeta' },
  reclamo: { nombre: 'Reclamo abierto', tono: 'error' },
  liberada: { nombre: 'Confirmada', tono: 'ok' },
  cancelada: { nombre: 'Cancelada', tono: 'gris' },
};

export const ACREDITADA_POR: Record<string, string> = {
  codigo: 'código de entrega',
  comprador: 'confirmación del comprador',
  evidencia: 'evidencia verificada',
  logistica: 'Logística',
  admin: 'decisión del admin',
};

export const TIPOS_EVENTO: Record<string, string> = {
  entrega_informada: 'El vendedor informó la entrega',
  evidencia_agregada: 'El vendedor agregó evidencia',
  recordatorio: 'Recordatorio al comprador',
  whatsapp_comprador: 'WhatsApp al comprador',
  codigo_incorrecto: 'Código incorrecto',
  codigo_validado: 'Código de entrega correcto',
  recepcion_acreditada: 'Recepción acreditada',
  respuesta_recibido: 'Comprador: recibí todo',
  respuesta_revisar: 'Comprador: recibí, estoy revisando',
  respuesta_no_recibido: 'Comprador: todavía no recibí',
  respuesta_problema: 'Comprador: tengo un problema',
  evidencia_verificada: 'Evidencia verificada',
  evidencia_rechazada: 'Evidencia no válida',
  pendiente_sin_evidencia: 'Sin respuesta y sin evidencia suficiente',
  escalada: 'Escalada al admin',
  decision_liberar: 'Admin: liberar saldo',
  decision_acreditar: 'Admin: acreditar y dejar correr la revisión',
  decision_cancelar: 'Admin: cancelar pedido',
  nota: 'Nota del admin',
  liberada: 'Saldo liberado',
};

export const ROLES_EVENTO: Record<string, string> = {
  vendedor: 'Vendedor',
  comprador: 'Comprador',
  logistica: 'Logística',
  admin: 'Admin',
  sistema: 'Sistema',
};

/** Ajustes editables en Admin → Entregas (tabla ajustes). */
export const AJUSTES_ENTREGA = [
  { clave: 'ent_aviso_1_min', nombre: '1er aviso al comprador', unidad: 'min', defecto: 0 },
  { clave: 'ent_aviso_2_min', nombre: '2º aviso', unidad: 'min', defecto: 30 },
  { clave: 'ent_aviso_3_min', nombre: '3er aviso', unidad: 'min', defecto: 60 },
  { clave: 'ent_aviso_4_min', nombre: '4º aviso', unidad: 'min', defecto: 180 },
  { clave: 'ent_espera_min', nombre: 'Espera por respuesta', unidad: 'min', defecto: 180 },
  { clave: 'ent_revision_min', nombre: 'Plazo de revisión', unidad: 'min', defecto: 60 },
  { clave: 'ent_escalar_horas', nombre: 'Escalar al admin a las', unidad: 'h', defecto: 24 },
  { clave: 'ent_admin_max_horas', nombre: 'Tiempo máximo del admin', unidad: 'h', defecto: 24 },
  { clave: 'ent_evidencia_min', nombre: 'Evidencias mínimas para informar', unidad: '', defecto: 1 },
  { clave: 'ent_eleg_min_ventas', nombre: 'Ventas entregadas para ser elegible', unidad: '', defecto: 3 },
  { clave: 'ent_codigo_max_intentos', nombre: 'Intentos del código antes de bloquear', unidad: '', defecto: 5 },
] as const;

export const INTERRUPTORES_ENTREGA = [
  { clave: 'ent_auto_validar', nombre: 'Validar sola la entrega con evidencia verificada', defecto: 1 },
  { clave: 'ent_eleg_kyc', nombre: 'Exigir identidad aprobada para ser elegible', defecto: 1 },
] as const;

export function esPdf(path: string) {
  return path.toLowerCase().endsWith('.pdf');
}
