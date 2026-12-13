// Alianzas financieras (0053): entidades y promociones bancarias. Nombres para mostrar y textos de beneficio.
import { gs } from './format';

export const TIPOS_ENTIDAD: Record<string, string> = {
  banco: 'Banco',
  cooperativa: 'Cooperativa',
  financiera: 'Financiera',
  procesadora: 'Procesadora de pagos',
  emisor: 'Emisor de tarjetas',
  otro: 'Otro aliado',
};

export const INTEGRACION: Record<string, { nombre: string; tono: 'gris' | 'alerta' | 'violeta' | 'ok' }> = {
  sin_contacto: { nombre: 'Sin contacto', tono: 'gris' },
  en_negociacion: { nombre: 'En negociación', tono: 'alerta' },
  convenio_firmado: { nombre: 'Convenio firmado', tono: 'violeta' },
  en_pruebas: { nombre: 'En pruebas', tono: 'violeta' },
  integrada: { nombre: 'Integrada', tono: 'ok' },
};

export const TIPOS_PROMO: Record<string, string> = {
  descuento: 'Descuento inmediato',
  reintegro: 'Reintegro bancario',
  cuotas: 'Cuotas sin intereses',
  envio: 'Envío gratis o bonificado',
  primera_compra: 'Primera compra',
  puntos: 'Puntos del banco',
  cupon: 'Cupón',
  campana: 'Campaña especial',
  comerciantes: 'Beneficio para comerciantes',
  mayorista: 'Financiación mayorista',
};

/** Qué significa cada tipo, en una línea, para el comprador */
export const EXPLICA_TIPO: Record<string, string> = {
  descuento: 'Pagás menos en el momento.',
  reintegro: 'Pagás el total y después tu banco te devuelve una parte.',
  cuotas: 'Pagás en cuotas sin intereses con tu tarjeta.',
  envio: 'El envío te sale gratis o más barato.',
  primera_compra: 'Beneficio para tu primera compra.',
  puntos: 'Sumás puntos de tu banco o cooperativa.',
  cupon: 'Un código de descuento de la entidad.',
  campana: 'Beneficio por tiempo limitado.',
  comerciantes: 'Para tiendas y revendedores.',
  mayorista: 'Para financiar compras mayoristas.',
};

export const ESTADOS_PROMO: Record<string, { nombre: string; tono: 'gris' | 'alerta' | 'violeta' | 'ok' | 'error' }> = {
  borrador: { nombre: 'Borrador', tono: 'gris' },
  aprobada: { nombre: 'Aprobada', tono: 'violeta' },
  publicada: { nombre: 'Publicada', tono: 'ok' },
  pausada: { nombre: 'Pausada', tono: 'alerta' },
  finalizada: { nombre: 'Finalizada', tono: 'gris' },
};

export const MEDIOS: Record<string, string> = {
  credito: 'Tarjeta de crédito',
  debito: 'Tarjeta de débito',
  qr: 'Pago con QR',
  transferencia: 'Transferencia',
  billetera: 'Billetera electrónica',
};

export const MODALIDADES: Record<string, string> = {
  marketplace: 'Compras en el catálogo',
  mayoristas: 'Mayoristas (reventa)',
  lotes: 'Lotes y remates',
  colectivas: 'Compras colectivas',
  envio: 'Envíos',
};

export const SEGMENTOS: Record<string, string> = {
  todos: 'Todos',
  club: 'Socios del Club',
  primera_compra: 'Primera compra',
  profesional: 'Tiendas Profesional',
  comerciantes: 'Comerciantes y revendedores',
};

export const DIAS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
export const CUOTAS_POSIBLES = [1, 2, 3, 6, 9, 10, 12, 18, 24];
export const TARJETAS_COMUNES = ['Visa', 'Mastercard', 'Credicard', 'Cabal', 'Panal', 'American Express', 'Bancard Check', 'Débito'];

export type Beneficio = {
  id: string;
  nombre: string;
  tipo: string;
  entidad_id?: string;
  entidad: string;
  entidad_tipo?: string;
  logo_path: string | null;
  entidad_url?: string | null;
  tarjetas?: string[];
  medios?: string[];
  descuento_pct: number;
  reintegro_pct: number;
  monto_fijo_gs: number;
  compra_minima_gs: number;
  tope_operacion_gs: number | null;
  tope_cliente_gs?: number | null;
  dias: number[];
  hora_desde?: string | null;
  hora_hasta?: string | null;
  categorias?: string[];
  con_tiendas?: boolean;
  modalidades?: string[];
  cuotas: number[];
  segmento: string;
  desde?: string;
  hasta?: string | null;
  acumula_multiplica?: boolean;
  acumula_club: boolean;
  acumula_cupones?: boolean;
  acreditacion_dias?: number | null;
  condiciones?: string;
  enlace_url?: string | null;
  financia?: string;
};

/** "20% de reintegro", "Hasta 12 cuotas sin intereses", "Gs. 20.000 de descuento en el envío" */
export function titularBeneficio(b: Pick<Beneficio, 'tipo' | 'descuento_pct' | 'reintegro_pct' | 'monto_fijo_gs' | 'cuotas'>): string {
  const pct = Number(b.descuento_pct) || Number(b.reintegro_pct);
  const monto = Number(b.monto_fijo_gs);
  const valor = pct ? `${pct.toLocaleString('es-PY')}%` : monto ? gs(monto) : '';
  switch (b.tipo) {
    case 'descuento':
      return `${valor} de descuento`;
    case 'reintegro':
      return `${valor} de reintegro`;
    case 'cuotas':
      return b.cuotas.length ? `Hasta ${Math.max(...b.cuotas)} cuotas sin intereses` : 'Cuotas sin intereses';
    case 'envio':
      return pct >= 100 ? 'Envío gratis' : valor ? `${valor} de descuento en el envío` : 'Envío bonificado';
    case 'primera_compra':
      return valor ? `${valor} en tu primera compra` : 'Beneficio en tu primera compra';
    default:
      return valor ? `${valor} · ${TIPOS_PROMO[b.tipo] ?? ''}` : TIPOS_PROMO[b.tipo] ?? b.tipo;
  }
}

/** Condiciones cortas: mínimo, tope, días */
export function condicionesCortas(b: Pick<Beneficio, 'compra_minima_gs' | 'tope_operacion_gs' | 'dias' | 'segmento'> & { hasta?: string | null }): string[] {
  const c: string[] = [];
  if (Number(b.compra_minima_gs) > 0) c.push(`compra mínima ${gs(b.compra_minima_gs)}`);
  if (b.tope_operacion_gs) c.push(`tope ${gs(b.tope_operacion_gs)} por compra`);
  if (b.dias?.length && b.dias.length < 7) c.push(`solo ${b.dias.map((d) => DIAS[d]).join(', ')}`);
  if (b.segmento && b.segmento !== 'todos') c.push(SEGMENTOS[b.segmento]?.toLowerCase() ?? b.segmento);
  return c;
}

/** Para ordenar: el porcentaje más alto primero */
export function pesoBeneficio(b: Pick<Beneficio, 'descuento_pct' | 'reintegro_pct' | 'monto_fijo_gs' | 'cuotas'>): number {
  return Math.max(Number(b.descuento_pct), Number(b.reintegro_pct)) * 1e7 + Number(b.monto_fijo_gs) + (b.cuotas?.length ? Math.max(...b.cuotas) : 0);
}

/** Una opción de public.bancos_cotizar() (0054): estimación, no cambia el cobro */
export type OpcionBanco = {
  id: string;
  nombre: string;
  tipo: string;
  entidad_id: string;
  entidad: string;
  logo_path: string | null;
  mia: boolean;
  medios: string[];
  tarjetas: string[];
  aplica: boolean;
  motivo: string | null;
  descuento_gs: number;
  paga_gs: number;
  reintegro_gs: number;
  costo_final_gs: number;
  ahorro_gs: number;
  acreditacion_dias: number | null;
  cuotas: { n: number; monto_gs: number }[];
  acumula_club: boolean;
  hasta: string | null;
};
export type CotizacionBancos = { sin_banco_gs: number; cuotas_visibles: boolean; opciones: OpcionBanco[] };

export type OrdenComparador = 'ahorro' | 'cuota' | 'costo';
export function ordenarOpciones(lista: OpcionBanco[], orden: OrdenComparador): OpcionBanco[] {
  const cuotaMin = (o: OpcionBanco) => (o.cuotas.length ? Math.min(...o.cuotas.map((c) => Number(c.monto_gs))) : Number(o.paga_gs));
  const f: Record<OrdenComparador, (a: OpcionBanco, b: OpcionBanco) => number> = {
    ahorro: (a, b) => Number(b.ahorro_gs) - Number(a.ahorro_gs),
    cuota: (a, b) => cuotaMin(a) - cuotaMin(b),
    costo: (a, b) => Number(a.costo_final_gs) - Number(b.costo_final_gs),
  };
  return [...lista].sort((a, b) => Number(b.aplica) - Number(a.aplica) || f[orden](a, b));
}

// ── Productos de las entidades y referidos (0056) ─────────────
export const TIPOS_PRODUCTO: Record<string, { nombre: string; texto: string }> = {
  cuenta: { nombre: 'Apertura de cuenta', texto: 'Abrí tu cuenta' },
  tarjeta: { nombre: 'Tarjeta de crédito', texto: 'Pedí tu tarjeta' },
  asociacion: { nombre: 'Asociación a cooperativa', texto: 'Asociate' },
  credito_comercial: { nombre: 'Crédito comercial', texto: 'Crédito para tu negocio' },
  emprendedores: { nombre: 'Financiación para emprendedores', texto: 'Financiá tu emprendimiento' },
  capital_operativo: { nombre: 'Capital operativo', texto: 'Capital para operar' },
  importacion: { nombre: 'Financiación de importaciones', texto: 'Financiá tus importaciones' },
  otro: { nombre: 'Otro producto', texto: 'Conocé más' },
};

export const PUBLICOS: Record<string, string> = {
  compradores: 'Compradores',
  comerciantes: 'Tiendas y revendedores',
  proveedores: 'Proveedores mayoristas',
};

export type ProductoFinanciero = {
  id: string; tipo: string; titulo: string; descripcion: string; requisitos: string; publico: string[]; hasta: string | null;
  entidad_id: string; entidad: string; entidad_tipo: string; logo_path: string | null;
};
