// Mayoristas: remates y liquidaciones (ver 0048_lotes_proveedores.sql)
type Tono = 'ok' | 'alerta' | 'error' | 'violeta' | 'lima' | 'gris';

export type Proveedor = {
  id: string;
  perfil_id: string | null;
  nombre: string;
  razon_social: string;
  ruc: string;
  telefono: string;
  email: string;
  rubro: string;
  contacto: string;
  deposito_direccion: string;
  deposito_ciudad: string;
  deposito_departamento: string;
  deposito_referencia: string;
  estado: 'pendiente' | 'aprobado' | 'rechazado' | 'suspendido';
  motivo: string | null;
  creado_en: string;
  cuenta_banco?: string;
  cuenta_titular?: string;
  cuenta_numero?: string;
  cuenta_documento?: string;
  cuenta_alias?: string;
};

export type TramoVolumen = { desde: number; neto_unidad_gs: number };

export type Lote = {
  id: string;
  numero: number;
  proveedor_id: string;
  nombre: string;
  categoria: string;
  estado_mercaderia: string;
  descripcion: string;
  fotos: string[];
  inventario: 'detallado' | 'agrupado';
  cantidad_total: number;
  marcas: string[];
  modelos: string[];
  talles: string[];
  colores: string[];
  neto_unidad_gs: number;
  neto_completo_gs: number | null;
  precio_volumen: TramoVolumen[];
  compra_minima: number;
  maximo_comprador: number | null;
  garantia: string;
  fecha_limite: string | null;
  costo_preparacion_gs: number;
  peso_unidad_kg: number | null;
  logistica: string[];
  acepta_parciales: boolean;
  solo_completo: boolean;
  acepta_colectiva: boolean;
  objetivo_unidades: number | null;
  colectiva_estado?: 'abierta' | 'pago' | 'confirmada' | 'fallida';
  divide_paquetes: boolean;
  compradores_eligen: boolean;
  solo_surtidos: boolean;
  estado: 'borrador' | 'en_revision' | 'aprobado' | 'rechazado' | 'pausado' | 'cerrado';
  motivo: string | null;
  enviado_en: string | null;
  revisado_en: string | null;
  creado_en: string;
  actualizado_en: string;
};

export type LoteItem = {
  id: string;
  lote_id: string;
  sku: string;
  marca: string;
  modelo: string;
  tipo: string;
  talle: string;
  color: string;
  condicion: string;
  cantidad: number;
  reservada: number;
  vendida: number;
  neto_unidad_gs: number | null;
};

export type Cotizacion = {
  modalidad: string;
  unidades: number;
  neto_gs: number;
  preparacion_gs: number;
  recargo_pct: number;
  minimo_gs: number;
  contribucion_gs: number;
  iva_gs: number;
  costos_gs: number;
  procesamiento_gs: number;
  reserva_gs: number;
  total_gs: number;
  por_unidad_gs: number;
  contribucion_pct: number | null;
};

export const ESTADOS_LOTE: Record<Lote['estado'], { nombre: string; tono: Tono }> = {
  borrador: { nombre: 'Borrador', tono: 'gris' },
  en_revision: { nombre: 'En revisión', tono: 'alerta' },
  aprobado: { nombre: 'Aprobado', tono: 'ok' },
  rechazado: { nombre: 'Para corregir', tono: 'error' },
  pausado: { nombre: 'Pausado', tono: 'gris' },
  cerrado: { nombre: 'Cerrado', tono: 'gris' },
};

export const ESTADOS_PROVEEDOR: Record<Proveedor['estado'], { nombre: string; tono: Tono }> = {
  pendiente: { nombre: 'Pendiente', tono: 'alerta' },
  aprobado: { nombre: 'Aprobado', tono: 'ok' },
  rechazado: { nombre: 'Rechazado', tono: 'error' },
  suspendido: { nombre: 'Suspendido', tono: 'gris' },
};

export const ESTADOS_MERCADERIA = [
  { valor: 'nuevo', nombre: 'Nuevo' },
  { valor: 'outlet', nombre: 'Outlet' },
  { valor: 'liquidacion', nombre: 'Liquidación / excedente' },
  { valor: 'temporada_pasada', nombre: 'Temporada pasada' },
  { valor: 'segunda_mano', nombre: 'Segunda mano' },
  { valor: 'mixto', nombre: 'Mixto' },
] as const;

export const nombreMercaderia = (v: string) => ESTADOS_MERCADERIA.find((e) => e.valor === v)?.nombre ?? v;

export const LOGISTICA_LOTE = [
  { valor: 'multienvios_domicilio', nombre: 'Transportadora a domicilio' },
  { valor: 'multienvios_sucursal', nombre: 'Transportadora · retiro en sucursal' },
  { valor: 'flete', nombre: 'Flete cotizado (bultos grandes)' },
] as const;

export const nombreLogistica = (v: string) => LOGISTICA_LOTE.find((e) => e.valor === v)?.nombre ?? v;

export const NOMBRE_MODALIDAD: Record<string, string> = {
  completo: 'Lote completo',
  microlote: 'Microlote / paquete / elegir prendas',
  colectiva: 'Compra colectiva (por participante)',
};

/** Condiciones de liquidación tal como las elige el proveedor */
export function condicionesLote(l: Pick<Lote, 'solo_completo' | 'acepta_parciales' | 'acepta_colectiva' | 'objetivo_unidades' | 'divide_paquetes' | 'compradores_eligen' | 'solo_surtidos'>) {
  if (l.solo_completo) return ['Solamente acepto liquidar el lote completo'];
  const c: string[] = [];
  if (l.acepta_parciales) c.push('Acepto ventas parciales');
  if (l.acepta_colectiva) c.push(`Acepto un objetivo mínimo colectivo${l.objetivo_unidades ? ` (${l.objetivo_unidades} unidades)` : ''}`);
  if (l.divide_paquetes) c.push('Acepto dividir el inventario en paquetes');
  if (l.compradores_eligen) c.push('Acepto que los compradores seleccionen productos');
  if (l.solo_surtidos) c.push('Solamente comercializo surtidos predefinidos');
  return c;
}

/** Columnas que reconoce la importación (encabezado del Excel / CSV, sin tildes ni mayúsculas) */
export const COLUMNAS_IMPORTACION: Record<keyof FilaInventario, string[]> = {
  sku: ['sku', 'codigo', 'cod', 'articulo', 'referencia'],
  marca: ['marca'],
  modelo: ['modelo', 'descripcion', 'producto', 'nombre'],
  tipo: ['tipo', 'prenda', 'categoria', 'rubro'],
  talle: ['talle', 'talla', 'size', 'numero'],
  color: ['color', 'colores'],
  condicion: ['condicion', 'estado'],
  cantidad: ['cantidad', 'unidades', 'stock', 'cant', 'qty'],
  neto_unidad_gs: ['precio', 'precio_neto', 'neto', 'precio_unitario', 'costo'],
};

export type FilaInventario = {
  sku: string;
  marca: string;
  modelo: string;
  tipo: string;
  talle: string;
  color: string;
  condicion: string;
  cantidad: number;
  neto_unidad_gs: number | null;
};

const sinTildes = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim().replace(/[\s.-]+/g, '_');

/** Convierte las filas de una planilla (primera fila = encabezado) en inventario. */
export function filasAInventario(tabla: string[][]): { filas: FilaInventario[]; errores: string[] } {
  const errores: string[] = [];
  const conDatos = tabla.filter((f) => f.some((c) => String(c ?? '').trim()));
  if (conDatos.length < 2) return { filas: [], errores: ['El archivo no tiene filas debajo del encabezado.'] };
  const cab = conDatos[0].map((c) => sinTildes(String(c ?? '')));
  const idx = Object.fromEntries(
    Object.entries(COLUMNAS_IMPORTACION).map(([k, alias]) => [k, cab.findIndex((c) => alias.includes(c))]),
  ) as Record<keyof FilaInventario, number>;
  if (idx.cantidad < 0) return { filas: [], errores: ['Falta la columna "cantidad".'] };
  if (idx.marca < 0 && idx.modelo < 0 && idx.sku < 0) return { filas: [], errores: ['Falta al menos una columna "marca", "modelo" o "sku".'] };
  const filas: FilaInventario[] = [];
  const skus = new Set<string>();
  conDatos.slice(1).forEach((f, i) => {
    const v = (k: keyof FilaInventario) => (idx[k] >= 0 ? String(f[idx[k]] ?? '').trim() : '');
    const nro = i + 2;
    const cantidad = Number(v('cantidad').replace(/\./g, '').replace(',', '.'));
    if (!Number.isInteger(cantidad) || cantidad < 1) {
      errores.push(`Fila ${nro}: cantidad no válida ("${v('cantidad')}")`);
      return;
    }
    const precioTxt = v('neto_unidad_gs').replace(/[^\d]/g, '');
    const sku = v('sku').slice(0, 60);
    if (sku && skus.has(sku)) {
      errores.push(`Fila ${nro}: el código "${sku}" está repetido`);
      return;
    }
    if (sku) skus.add(sku);
    filas.push({
      sku,
      marca: v('marca').slice(0, 60),
      modelo: v('modelo').slice(0, 100),
      tipo: v('tipo').slice(0, 40),
      talle: v('talle').slice(0, 20),
      color: v('color').slice(0, 40),
      condicion: v('condicion').slice(0, 40),
      cantidad,
      neto_unidad_gs: precioTxt ? Number(precioTxt) : null,
    });
  });
  return { filas, errores };
}

export const PLANTILLA_CSV =
  'sku;marca;modelo;tipo;talle;color;condicion;cantidad;precio_neto\n' +
  'ZR-001;Zara;Campera puffer;campera;M;Negro;Nuevo con etiqueta;12;65000\n' +
  'ZR-002;Zara;Campera puffer;campera;L;Negro;Nuevo con etiqueta;8;65000\n' +
  'MG-114;Mango;Buzo básico;buzo;S;Gris;Nuevo sin etiqueta;20;\n';

/** Parámetros del cálculo de precio (tabla ajustes), editables en Admin → Mayoristas → Precios */
export const PARAMS_PRECIO_LOTES = [
  { clave: 'lot_recargo_completo_pct', nombre: 'Recargo lote completo', unidad: '%', defecto: 8 },
  { clave: 'lot_recargo_colectiva_pct', nombre: 'Recargo compra colectiva', unidad: '%', defecto: 10 },
  { clave: 'lot_recargo_microlote_pct', nombre: 'Recargo microlote, surtido o elegir prendas', unidad: '%', defecto: 12 },
  { clave: 'lot_minimo_completo_gs', nombre: 'Contribución mínima por pedido · lote completo', unidad: 'Gs', defecto: 15000 },
  { clave: 'lot_minimo_colectiva_gs', nombre: 'Contribución mínima por pedido · colectiva', unidad: 'Gs', defecto: 15000 },
  { clave: 'lot_minimo_microlote_gs', nombre: 'Contribución mínima por pedido · microlote', unidad: 'Gs', defecto: 15000 },
  { clave: 'lot_costos_pedido_gs', nombre: 'Otros costos fijos por pedido', unidad: 'Gs', defecto: 2500 },
  { clave: 'lot_reserva_pct', nombre: 'Reserva de contingencias', unidad: '%', defecto: 1 },
] as const;

// ── Tanda 2: compra de lotes (0049) ─────────────────────────────
export type Paquete = {
  id: string;
  lote_id: string;
  nombre: string;
  garantizado: string;
  unidades: number;
  cantidad: number;
  reservados: number;
  vendidos: number;
  neto_gs: number | null;
  lote_paquete_items?: { item_id: string; cantidad: number }[];
};

export type Regla = { id: string; lote_id: string; dimension: string; valor: string; min_pct: number; max_pct: number };

export const DIMENSIONES_REGLA = [
  { valor: 'talle', nombre: 'Talle' },
  { valor: 'marca', nombre: 'Marca' },
  { valor: 'modelo', nombre: 'Modelo' },
  { valor: 'tipo', nombre: 'Tipo de prenda' },
  { valor: 'color', nombre: 'Color' },
  { valor: 'condicion', nombre: 'Condición' },
] as const;
export const nombreDimension = (v: string) => DIMENSIONES_REGLA.find((d) => d.valor === v)?.nombre ?? v;

export function textoRegla(r: Pick<Regla, 'dimension' | 'valor' | 'min_pct' | 'max_pct'>) {
  const n = (x: number) => String(Number(x)).replace('.', ',');
  const d = `${nombreDimension(r.dimension).toLowerCase()} ${r.valor}`;
  if (Number(r.min_pct) > 0 && Number(r.max_pct) < 100) return `Entre ${n(r.min_pct)}% y ${n(r.max_pct)}% del pedido: ${d}`;
  if (Number(r.min_pct) > 0) return `Al menos ${n(r.min_pct)}% del pedido: ${d}`;
  return `Como máximo ${n(r.max_pct)}% del pedido: ${d}`;
}

export const MODALIDADES_COMPRA: Record<string, { nombre: string; ayuda: string }> = {
  completo: { nombre: 'Lote completo', ayuda: 'Te llevás todo lo que queda disponible.' },
  microlote: { nombre: 'Microlote surtido', ayuda: 'Elegís cuántas unidades; te armamos un surtido proporcional al lote.' },
  surtido: { nombre: 'Paquetes surtidos', ayuda: 'Paquetes armados por el proveedor, con composición garantizada.' },
  elegir: { nombre: 'Elegir prendas', ayuda: 'Armás tu pedido eligiendo marca, modelo, talle y color.' },
  colectiva: { nombre: 'Compra colectiva', ayuda: 'Te sumás con otros compradores para llegar al objetivo y pagar precio por volumen.' },
};

/** Estado de una compra colectiva (lote_colectiva) */
export type ColectivaInfo = {
  objetivo: number;
  comprometidas: number;
  financiadas: number;
  restante: number;
  participantes: number;
  cierre: string | null;
  estado: 'abierta' | 'pago' | 'confirmada' | 'fallida';
  cerrada_en: string | null;
  horas_pago: number;
  por_unidad_gs?: number;
};

export const ESTADOS_COLECTIVA: Record<ColectivaInfo['estado'], { nombre: string; tono: Tono }> = {
  abierta: { nombre: 'Juntando compradores', tono: 'violeta' },
  pago: { nombre: 'Objetivo alcanzado: pagando', tono: 'alerta' },
  confirmada: { nombre: 'Confirmada', tono: 'ok' },
  fallida: { nombre: 'No llegó al objetivo', tono: 'gris' },
};

export type PedidoLote = {
  id: string;
  numero: number;
  lote_id: string;
  comprador_id: string;
  modalidad: string;
  unidades: number;
  neto_gs: number;
  preparacion_gs: number;
  cotizacion: Cotizacion;
  precio_gs: number;
  envio_modalidad: string;
  peso_kg: number | null;
  envio_a_cotizar: boolean;
  envio_gs: number | null;
  total_gs: number | null;
  entrega: { nombre?: string; ci?: string; telefono?: string; ciudad?: string; departamento?: string; direccion?: string; referencia?: string };
  estado: 'anotado' | 'cotizando_envio' | 'esperando_pago' | 'pago_en_revision' | 'pagado' | 'cancelado' | 'vencido' | 'a_reintegrar' | 'reintegrado';
  confirmado?: boolean;
  reintegrado_en?: string | null;
  reintegro_nota?: string | null;
  colectiva?: ColectivaInfo | null;
  recepcion?: 'pendiente' | 'conforme' | 'reclamo' | null;
  recepcion_en?: string | null;
  recepcion_nota?: string | null;
  reclamo?: { numero: number; tipo: string; estado: string; resolucion: string | null; compensacion_gs: number | null; resuelto_en: string | null } | null;
  pago_proveedor?: PagoProveedor;
  envio?: { codigo: string; estado: EstadoEnvioLote; estado_desde: string; modalidad: string; guia: string | null; paquetes: number | null;
    entregado_en: string | null; retiro_fecha: string | null; transportadora: string | null } | null;
  reservado_hasta: string | null;
  comprobante_path: string | null;
  motivo: string | null;
  estado_desde: string;
  pagado_en: string | null;
  creado_en: string;
  pedido_lote_items?: { cantidad: number; descripcion: string; neto_unidad_gs: number }[];
  lotes?: { numero: number; nombre: string; fotos: string[] } | null;
};

export const ESTADOS_PEDIDO_LOTE: Record<PedidoLote['estado'], { nombre: string; tono: Tono }> = {
  anotado: { nombre: 'Anotado (sin pagar)', tono: 'violeta' },
  cotizando_envio: { nombre: 'Cotizando envío', tono: 'alerta' },
  esperando_pago: { nombre: 'Esperando pago', tono: 'alerta' },
  pago_en_revision: { nombre: 'Pago en revisión', tono: 'violeta' },
  pagado: { nombre: 'Pagado', tono: 'ok' },
  cancelado: { nombre: 'Cancelado', tono: 'gris' },
  vencido: { nombre: 'Reserva vencida', tono: 'gris' },
  a_reintegrar: { nombre: 'Devolver dinero', tono: 'error' },
  reintegrado: { nombre: 'Dinero devuelto', tono: 'gris' },
};

/** Lo que ve el comprador de un lote (lote_publico) */
export type LotePublico = {
  id: string;
  numero: number;
  nombre: string;
  categoria: string;
  estado_mercaderia: string;
  descripcion: string;
  fotos: string[];
  inventario: 'detallado' | 'agrupado';
  cantidad_total: number;
  disponibles: number;
  marcas: string[];
  modelos: string[];
  talles: string[];
  colores: string[];
  compra_minima: number;
  maximo_comprador: number | null;
  garantia: string;
  fecha_limite: string | null;
  peso_unidad_kg: number | null;
  logistica: string[];
  modalidades: string[];
  items: { id: string; marca: string; modelo: string; tipo: string; talle: string; color: string; condicion: string; disponible: number }[];
  paquetes: { id: string; nombre: string; garantizado: string; unidades: number; disponibles: number; precio_gs: number; composicion: { cantidad: number; descripcion: string }[] }[];
  reglas: Pick<Regla, 'dimension' | 'valor' | 'min_pct' | 'max_pct'>[];
  colectiva: ColectivaInfo | null;
  puede_comprar: string | null;
};

export type LoteCatalogo = Pick<LotePublico, 'id' | 'numero' | 'nombre' | 'categoria' | 'estado_mercaderia' | 'fotos' | 'cantidad_total' | 'disponibles' | 'marcas' | 'talles' | 'colores' | 'compra_minima' | 'fecha_limite' | 'modalidades'> & {
  desde_por_unidad_gs: number;
  desde_unidades: number;
  colectiva: ColectivaInfo | null;
};

export type CotizacionPedido = {
  armado: { unidades: number; neto_gs: number; peso_kg: number | null; lineas: { cantidad: number; descripcion: string }[] };
  cotizacion: Cotizacion;
  envio_a_cotizar: boolean;
  envio_gs: number | null;
  total_gs: number | null;
  puede_comprar: string | null;
};

// ─── Logística de lotes (tanda 4) ───
export type EstadoEnvioLote = 'preparando' | 'listo' | 'retirado' | 'en_transito' | 'disponible_retiro' | 'en_reparto' | 'entregado' | 'entrega_fallida' | 'cancelado';
export type PagoProveedor = 'pendiente' | 'retenido' | 'a_pagar' | 'pagado' | 'anulado';

export const ESTADOS_ENVIO_LOTE: Record<EstadoEnvioLote, { nombre: string; tono: Tono }> = {
  preparando: { nombre: 'Para preparar', tono: 'alerta' },
  listo: { nombre: 'Listo para retirar', tono: 'violeta' },
  retirado: { nombre: 'Retirado', tono: 'violeta' },
  en_transito: { nombre: 'En tránsito', tono: 'violeta' },
  disponible_retiro: { nombre: 'Disponible en sucursal', tono: 'violeta' },
  en_reparto: { nombre: 'En reparto', tono: 'violeta' },
  entregado: { nombre: 'Entregado', tono: 'ok' },
  entrega_fallida: { nombre: 'Entrega fallida', tono: 'error' },
  cancelado: { nombre: 'Cancelado', tono: 'gris' },
};

export const PAGOS_PROVEEDOR: Record<PagoProveedor, { nombre: string; tono: Tono }> = {
  pendiente: { nombre: 'Se paga al recibirlo el comprador', tono: 'gris' },
  retenido: { nombre: 'Retenido por reclamo', tono: 'error' },
  a_pagar: { nombre: 'A pagar', tono: 'alerta' },
  pagado: { nombre: 'Pagado', tono: 'ok' },
  anulado: { nombre: 'Sin pago (reclamo)', tono: 'gris' },
};

/** Orden de preparación tal como la ve el proveedor (mis_envios_lote): sin datos del comprador */
export type EnvioLoteProveedor = {
  id: string;
  codigo: string;
  estado: EstadoEnvioLote;
  estado_desde: string;
  modalidad: 'domicilio' | 'sucursal' | 'flete';
  paquetes: number | null;
  peso_kg: number | null;
  dimensiones: string | null;
  guia: string | null;
  preparado_en: string | null;
  retirado_en: string | null;
  entregado_en: string | null;
  creado_en: string;
  retiro: { codigo: string; fecha: string; estado: string } | null;
  transportadora: string | null;
  pedido_numero: number;
  unidades: number;
  ciudad: string | null;
  peso_estimado_kg: number | null;
  monto_gs: number;
  pago_proveedor: PagoProveedor;
  pago_proveedor_en: string | null;
  pago_proveedor_ref: string | null;
  descuento_gs?: number;
  faltante_informado?: boolean;
  recepcion: string | null;
  recepcion_en: string | null;
  lote: { id: string; numero: number; nombre: string };
  lineas: { cantidad: number; descripcion: string }[];
};

/** Retiro en un depósito con sus envíos (tr_retiros_lote) */
export type RetiroLote = {
  id: string;
  codigo: string;
  fecha: string;
  estado: 'programado' | 'retirado' | 'cancelado';
  deposito: { nombre?: string; telefono?: string; direccion?: string; ciudad?: string; departamento?: string; referencia?: string };
  retirado_en: string | null;
  nota: string | null;
  transportadora_id: string | null;
  envios: {
    id: string; codigo: string; estado: EstadoEnvioLote; estado_desde: string; modalidad: string; paquetes: number | null; peso_kg: number | null;
    dimensiones: string | null; guia: string | null; nota_proveedor: string | null; fotos: string[]; pedido_numero: number; unidades: number;
    destinatario: PedidoLote['entrega']; historial: { estado: string; rol: string; nota: string | null; en: string }[];
  }[];
};

export type PagoProveedorResumen = {
  id: string; nombre: string; razon_social: string; ruc: string; telefono: string;
  cuenta: { banco: string; titular: string; numero: string; documento: string; alias: string };
  a_pagar_gs: number; a_pagar_n: number; en_camino_gs: number; retenido_gs: number; pagado_gs: number;
  reclamos: { id: string; numero: number; monto_gs: number; nota: string | null; en: string | null; codigo: string | null }[];
};

// ── Tanda 5: reclamos, diferencias y panel ──
export const TIPOS_RECLAMO_LOTE: Record<string, string> = {
  faltante: 'Faltan prendas',
  mercaderia_distinta: 'Llegó otra mercadería',
  danado: 'Llegó dañado',
  otro: 'Otro problema',
  faltante_proveedor: 'Al proveedor le falta mercadería',
  entrega_fallida: 'No se pudo entregar',
};

export const ESTADOS_RECLAMO: Record<string, { nombre: string; tono: Tono }> = {
  abierta: { nombre: 'Abierto', tono: 'error' },
  en_gestion: { nombre: 'En gestión', tono: 'alerta' },
  resuelta: { nombre: 'Resuelto', tono: 'ok' },
  descartada: { nombre: 'Descartado', tono: 'gris' },
};

export const DECISION_PAGO: Record<string, string> = {
  pagar: 'Se le paga completo al proveedor',
  descontar: 'Se le descuenta al proveedor',
  no_pagar: 'No se le paga al proveedor',
};

export const TIPOS_DIFERENCIA: Record<string, string> = {
  faltante: 'Faltante',
  sobrante: 'Sobrante',
  peso: 'Peso distinto',
  ajuste: 'Ajuste de stock',
};

export type ReclamoLoteAdmin = {
  id: string; numero: number; tipo: string; estado: string; descripcion: string; origen: string;
  monto_afectado_gs: number | null; creado_en: string; resolucion: string | null; compensacion_gs: number | null;
  decision_pago: string | null; resuelto_en: string | null;
  pedido: { id: string; numero: number; unidades: number; estado: string; total_gs: number | null; precio_gs: number;
    monto_proveedor_gs: number; neto_gs: number; pago_proveedor: PagoProveedor; recepcion: string | null;
    comprador: string | null; telefono: string | null; ciudad: string | null };
  lote: { id: string; numero: number; nombre: string; proveedor: string; proveedor_tel: string | null };
  envio: { codigo: string; estado: EstadoEnvioLote } | null;
  lineas: { cantidad: number; descripcion: string }[];
  eventos: { actor_rol: string; texto: string; evidencias: string[] | null; creado_en: string }[];
};

export type DiferenciaLote = {
  id: string; tipo: string; origen: string; unidades: number; peso_esperado_kg: number | null; peso_real_kg: number | null;
  descripcion: string | null; estado: 'abierta' | 'resuelta'; resolucion: string | null; creado_en: string; incidencia_id: string | null;
  lote: { id: string; numero: number; nombre: string }; pedido_numero: number | null; envio: string | null;
};

export type PanelLotes = {
  totales: { pedidos: number; pedidos_pagados: number; unidades_vendidas: number; ventas_gs: number; envios_gs: number;
    proveedores_gs: number; contribucion_gs: number; compradores: number; por_estado: Record<string, number>; por_modalidad: Record<string, number> };
  lotes: { id: string; numero: number; nombre: string; estado: Lote['estado']; proveedor: string; foto: string | null; cantidad_total: number;
    disponibles: number; acepta_colectiva: boolean; colectiva_estado: string | null; fecha_limite: string | null; vendidas: number;
    ventas_gs: number; contribucion_gs: number; compradores: number; pedidos: number; reclamos: number; diferencias: number }[];
  compradores: { alias: string; ciudad: string | null; pedidos: number; unidades: number; total_gs: number }[];
  colectivas: { id: string; numero: number; nombre: string; estado: ColectivaInfo['estado']; cerrada_en: string | null; info: ColectivaInfo | null }[];
  retiros: { programados: number; atrasados: number; retirados: number };
  envios: Record<string, number>;
  sin_preparar: number;
  reclamos_abiertos: number;
  diferencias_abiertas: number;
  devoluciones: { n: number; gs: number };
  pagos: { a_pagar_gs: number; retenido_gs: number };
};
