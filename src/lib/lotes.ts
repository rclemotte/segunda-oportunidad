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
  { valor: 'multienvios_domicilio', nombre: 'Multienvíos a domicilio' },
  { valor: 'multienvios_sucursal', nombre: 'Multienvíos a sucursal' },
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
