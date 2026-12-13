// Pasamanos Envíos (conductores propios y comercios externos) · migración 0058

export type EstadoAlta = 'pendiente' | 'aprobado' | 'rechazado' | 'suspendido';
export type EstadoDoc = 'pendiente' | 'aprobado' | 'rechazado' | 'vencido' | 'reemplazado';
type Tono = 'ok' | 'alerta' | 'error' | 'violeta' | 'gris';

export const ESTADOS_ALTA: Record<EstadoAlta, { nombre: string; tono: Tono }> = {
  pendiente: { nombre: 'En revisión', tono: 'alerta' },
  aprobado: { nombre: 'Aprobado', tono: 'ok' },
  rechazado: { nombre: 'Para corregir', tono: 'error' },
  suspendido: { nombre: 'Suspendido', tono: 'error' },
};

export const ESTADOS_DOC: Record<EstadoDoc, { nombre: string; tono: Tono }> = {
  pendiente: { nombre: 'En revisión', tono: 'alerta' },
  aprobado: { nombre: 'Aprobado', tono: 'ok' },
  rechazado: { nombre: 'Rechazado', tono: 'error' },
  vencido: { nombre: 'Vencido', tono: 'error' },
  reemplazado: { nombre: 'Reemplazado', tono: 'gris' },
};

/** Categorías Estándar (bajo riesgo): las únicas habilitadas hasta tener seguro. */
export const CATEGORIAS_ESTANDAR = [
  { id: 'ropa', nombre: 'Ropa' },
  { id: 'calzado', nombre: 'Calzado' },
  { id: 'accesorios', nombre: 'Accesorios (carteras, cintos, gorras)' },
  { id: 'cosmetica', nombre: 'Cosmética y perfumería' },
  { id: 'hogar', nombre: 'Hogar y decoración (no frágil)' },
  { id: 'libreria', nombre: 'Librería y papelería' },
  { id: 'juguetes', nombre: 'Juguetes' },
  { id: 'otros', nombre: 'Otros productos de bajo riesgo' },
];

export const VENDE_POR = [
  { id: 'instagram', nombre: 'Instagram' },
  { id: 'whatsapp', nombre: 'WhatsApp' },
  { id: 'web', nombre: 'Página web' },
  { id: 'local', nombre: 'Local físico' },
  { id: 'pasamanos', nombre: 'Pasamanos' },
];

export const VOLUMENES = ['Menos de 20 por mes', '20 a 100 por mes', '100 a 300 por mes', 'Más de 300 por mes'];

export const BANCOS = ['Banco Itaú', 'Banco Continental', 'Banco Basa', 'Ueno', 'Banco GNB', 'Banco Familiar', 'Banco Atlas', 'Sudameris', 'Visión Banco', 'Banco Río', 'Interfisa', 'Otro'];

export const COMBUSTIBLES = [
  { id: 'nafta', nombre: 'Nafta' },
  { id: 'diesel', nombre: 'Diésel' },
  { id: 'flex', nombre: 'Flex' },
  { id: 'gnc', nombre: 'GNC' },
  { id: 'electrico', nombre: 'Eléctrico' },
  { id: 'otro', nombre: 'Otro' },
];

export type Comercio = {
  id: string;
  numero: number;
  perfil_id: string;
  nombre: string;
  razon_social: string;
  ruc: string;
  representante: string;
  telefono: string;
  email: string;
  direccion: string;
  ciudad: string;
  departamento: string;
  referencia: string;
  lat: number | null;
  lng: number | null;
  horarios_atencion: string;
  horarios_retiro: string;
  categorias: string[];
  volumen_estimado: string;
  vende_por: string[];
  fact_razon_social: string;
  fact_ruc: string;
  fact_email: string;
  estado: EstadoAlta;
  motivo: string | null;
  creado_en: string;
};

export type Sucursal = {
  id: string;
  comercio_id: string;
  nombre: string;
  direccion: string;
  ciudad: string;
  departamento: string;
  referencia: string;
  lat: number | null;
  lng: number | null;
  horarios_retiro: string;
  activo: boolean;
};

export type Conductor = {
  id: string;
  numero: number;
  perfil_id: string;
  nombre: string;
  apellido: string;
  cedula: string;
  fecha_nacimiento: string | null;
  telefono: string;
  email: string;
  domicilio: string;
  ciudad: string;
  departamento: string;
  banco: string;
  cuenta_numero: string;
  cuenta_titular: string;
  cuenta_ci: string;
  referencias: string;
  zonas: string[];
  nivel: string;
  estado: EstadoAlta;
  suspension_auto: boolean;
  motivo: string | null;
  creado_en: string;
};

export type TipoVehiculo = {
  codigo: string;
  nombre: string;
  clase: 'moto' | 'auto' | 'utilitario';
  orden: number;
  capacidad_litros: number;
  peso_max_kg: number;
  consumo_km_l: number;
  desgaste_km_gs: number;
  remuneracion_hora_gs: number;
  factor_ocupacion: number;
  activo: boolean;
};

export type Vehiculo = {
  id: string;
  conductor_id: string;
  tipo: string;
  marca: string;
  modelo: string;
  anio: number | null;
  combustible: string;
  matricula: string;
  color: string;
  consumo_km_l: number | null;
  capacidad_litros: number | null;
  peso_max_kg: number | null;
  dimensiones: string;
  compartimiento: string;
  seguridad: string;
  valor_max_gs: number | null;
  estado: 'pendiente' | 'aprobado' | 'rechazado';
  motivo: string | null;
  activo: boolean;
};

export type DocRequerido = {
  dueno: 'conductor' | 'vehiculo' | 'comercio';
  tipo: string;
  nombre: string;
  obligatorio: boolean;
  con_vencimiento: boolean;
  ayuda: string;
  orden: number;
};

export type DocLogistica = {
  id: string;
  dueno: 'conductor' | 'vehiculo' | 'comercio';
  conductor_id: string | null;
  vehiculo_id: string | null;
  comercio_id: string | null;
  tipo: string;
  archivos: string[];
  numero: string;
  vence: string | null;
  estado: EstadoDoc;
  motivo: string | null;
  creado_en: string;
};

export type Nivel = { codigo: string; nombre: string; orden: number; tope_paquete_gs: number; tope_ruta_gs: number; descripcion: string };

export type MiConductor = {
  id: string;
  estado: EstadoAlta;
  nivel: string;
  faltantes: string[];
  habilitado: boolean;
  tope_paquete_gs: number;
  tope_ruta_gs: number;
};

/** El documento que cuenta de cada tipo: el más nuevo que no fue reemplazado. */
export function docActual(docs: DocLogistica[], tipo: string, vehiculoId?: string) {
  return docs
    .filter((d) => d.tipo === tipo && d.estado !== 'reemplazado' && (vehiculoId ? d.vehiculo_id === vehiculoId : d.dueno !== 'vehiculo'))
    .sort((a, b) => b.creado_en.localeCompare(a.creado_en))[0];
}

/** Días hasta el vencimiento (negativo = vencido). */
export function diasParaVencer(vence: string | null) {
  if (!vence) return null;
  const hoy = new Date(new Date().toISOString().slice(0, 10));
  return Math.round((new Date(vence).getTime() - hoy.getTime()) / 86400000);
}

// ── Tanda 2 (0059): envíos, pagos y seguimiento ──

export type EstadoEnvioPe =
  | 'sin_ubicacion' | 'cotizado' | 'pago_pendiente' | 'pagado' | 'en_ruta' | 'retirado' | 'entregado'
  | 'entrega_fallida' | 'devuelto' | 'cancelado' | 'reembolso_pendiente' | 'reembolsado';

export const ESTADOS_ENVIO_PE: Record<EstadoEnvioPe, { nombre: string; tono: Tono }> = {
  sin_ubicacion: { nombre: 'Falta ubicación', tono: 'alerta' },
  cotizado: { nombre: 'Cotizado', tono: 'violeta' },
  pago_pendiente: { nombre: 'Pago pendiente', tono: 'alerta' },
  pagado: { nombre: 'Pagado', tono: 'ok' },
  en_ruta: { nombre: 'En ruta', tono: 'violeta' },
  retirado: { nombre: 'Retirado', tono: 'violeta' },
  entregado: { nombre: 'Entregado', tono: 'ok' },
  entrega_fallida: { nombre: 'No entregado', tono: 'error' },
  devuelto: { nombre: 'Devuelto', tono: 'gris' },
  cancelado: { nombre: 'Cancelado', tono: 'gris' },
  reembolso_pendiente: { nombre: 'Reembolso pendiente', tono: 'alerta' },
  reembolsado: { nombre: 'Reembolsado', tono: 'gris' },
};

export type EstadoPagoPe = 'pendiente' | 'comprobante_recibido' | 'acreditado' | 'rechazado' | 'anulado';
export const ESTADOS_PAGO_PE: Record<EstadoPagoPe, { nombre: string; tono: Tono }> = {
  pendiente: { nombre: 'Esperando transferencia', tono: 'alerta' },
  comprobante_recibido: { nombre: 'Verificando en el banco', tono: 'violeta' },
  acreditado: { nombre: 'Acreditado', tono: 'ok' },
  rechazado: { nombre: 'Revisar', tono: 'error' },
  anulado: { nombre: 'Anulado', tono: 'gris' },
};

export type EnvioPe = {
  id: string;
  codigo: string;
  comercio_id: string;
  sucursal_id: string | null;
  pedido_externo: string;
  retiro_direccion: string;
  retiro_lat: number;
  retiro_lng: number;
  retiro_fecha: string;
  retiro_desde: string | null;
  retiro_hasta: string | null;
  dest_nombre: string;
  dest_telefono: string;
  dest_direccion: string;
  dest_ciudad: string;
  dest_referencia: string;
  dest_lat: number | null;
  dest_lng: number | null;
  dest_ubicacion_confirmada: boolean;
  dest_disponibilidad: string;
  entrega_desde: string | null;
  entrega_hasta: string | null;
  categoria: string;
  contenido: string;
  cantidad: number;
  valor_declarado_gs: number;
  peso_kg: number;
  largo_cm: number;
  ancho_cm: number;
  alto_cm: number;
  fragil: boolean;
  precinto: string;
  fotos: string[];
  respaldo_valor: string[];
  distancia_km: number | null;
  duracion_min: number | null;
  distancia_fuente: 'ors' | 'estimada' | null;
  tarifa_gs: number | null;
  cotizado_en: string | null;
  estado: EstadoEnvioPe;
  estado_desde: string;
  pago_id: string | null;
  reembolso_ref: string | null;
  motivo_cancelacion: string | null;
  token: string;
  prueba: boolean;
  ruta_id?: string | null;
  motivo_fallida?: string | null;
  entregado_en?: string | null;
  intentos_codigo?: number;
  creado_en: string;
};

export type PagoPe = {
  id: string;
  referencia: string;
  comercio_id: string;
  monto_gs: number;
  estado: EstadoPagoPe;
  vence_en: string;
  comprobante_path: string | null;
  comprobante_en: string | null;
  referencia_banco: string | null;
  acreditado_en: string | null;
  motivo: string | null;
  prueba: boolean;
  creado_en: string;
};

export type EventoPe = { id: number; envio_id: string; estado: string | null; tipo: string; nota: string | null; publico: boolean; actor: string; creado_en: string };
export type CategoriaPe = { id: string; nombre: string; clase: string; habilitada: boolean; orden: number; ejemplos: string };
export type TramoPe = { hasta_km: number; precio_gs: number };

export const DECLARACION_VERSION = '0.1';
export const DECLARACION_TEXTO = [
  'El contenido declarado corresponde a la mercadería que entrego.',
  'La mercadería es lícita y tengo autorización para venderla o transportarla.',
  'El valor declarado es el valor real.',
  'El embalaje es adecuado y está cerrado de forma que se note si se abre.',
  'No incluí productos prohibidos (armas, dinero, sustancias prohibidas ni nada ilegal).',
  'Acepto las condiciones de transporte y de cobertura de Pasamanos Envíos.',
];

export function urlSeguimiento(token: string) {
  const sitio = (process.env.NEXT_PUBLIC_SITE_URL || 'https://www.pasamanos.com.py').replace(/\/$/, '');
  return `${sitio}/seguimiento/${token}`;
}

/** Mensajes listos para que la tienda abra su propio WhatsApp (modalidad B). */
export function mensajesTienda(e: Pick<EnvioPe, 'dest_nombre' | 'codigo' | 'retiro_fecha' | 'token' | 'estado'>, comercio: string) {
  const nombre = e.dest_nombre.split(' ')[0];
  const link = urlSeguimiento(e.token);
  return [
    { id: 'seguimiento', texto: 'Compartir seguimiento', msg: `Hola, ${nombre}. Te escribimos de ${comercio}. Tu pedido sale con Pasamanos Envíos (${e.codigo}). Podés seguirlo acá: ${link}` },
    { id: 'ubicacion', texto: 'Pedir ubicación', msg: `Hola, ${nombre}. Para llevarte tu pedido de ${comercio}, confirmá tu ubicación y en qué horario podés recibir: ${link}` },
    { id: 'disponibilidad', texto: 'Confirmar disponibilidad', msg: `Hola, ${nombre}. ¿Vas a poder recibir tu pedido de ${comercio}? Confirmá tu horario acá: ${link}` },
    { id: 'programada', texto: 'Avisar entrega programada', msg: `Hola, ${nombre}. Tu pedido de ${comercio} se retira el ${e.retiro_fecha.split('-').reverse().join('/')} y te avisamos cuando esté en camino. Seguimiento: ${link}` },
    { id: 'incidencia', texto: 'Avisar un problema', msg: `Hola, ${nombre}. Te escribimos de ${comercio} por tu envío ${e.codigo}: ` },
  ];
}

// ── Tanda 3 (0060): bloques horarios y rutas ──

export type BloquePe = {
  codigo: string;
  nombre: string;
  orden: number;
  retiro_desde: string;
  retiro_hasta: string;
  entrega_desde: string;
  entrega_hasta: string;
  corte: string;
  corte_dia_anterior: boolean;
  activo: boolean;
};

export type EstadoRutaPe = 'en_revision' | 'publicada' | 'asignada' | 'en_curso' | 'finalizada' | 'cancelada';
export const ESTADOS_RUTA_PE: Record<EstadoRutaPe, { nombre: string; tono: Tono }> = {
  en_revision: { nombre: 'Para revisar', tono: 'alerta' },
  publicada: { nombre: 'Buscando conductor', tono: 'violeta' },
  asignada: { nombre: 'Con conductor', tono: 'ok' },
  en_curso: { nombre: 'En curso', tono: 'ok' },
  finalizada: { nombre: 'Finalizada', tono: 'gris' },
  cancelada: { nombre: 'Cancelada', tono: 'gris' },
};

export type RutaPe = {
  id: string;
  codigo: string;
  fecha: string;
  bloque: string;
  estado: EstadoRutaPe;
  zona: string;
  paquetes: number;
  paradas: number;
  km: number;
  minutos: number;
  peso_kg: number;
  volumen_l: number;
  valor_gs: number;
  valor_max_paquete_gs: number;
  tipo_minimo: string | null;
  distancia_fuente: 'ors' | 'estimada';
  ingreso_gs: number;
  pago_conductor_gs: number;
  pago_ajustado: boolean;
  contribucion_gs: number;
  contribucion_obj_gs: number;
  motivo_revision: string | null;
  conductor_id: string | null;
  vehiculo_id: string | null;
  publicada_en: string | null;
  aceptada_en: string | null;
  motivo_cancelacion: string | null;
  prueba: boolean;
  creado_en: string;
  iniciada_en?: string | null;
  finalizada_en?: string | null;
  ultima_lat?: number | null;
  ultima_lng?: number | null;
  ultima_pos_en?: string | null;
};

export type ParadaPe = {
  id: string;
  ruta_id: string;
  orden: number;
  tipo: 'retiro' | 'entrega';
  envio_id: string;
  lat: number;
  lng: number;
  direccion: string;
  ciudad: string;
  estado?: 'pendiente' | 'hecha' | 'fallida' | 'devuelta' | 'no_retirado';
  hecha_en?: string | null;
};

/** Ruta publicada que ve un conductor (sin datos del destinatario). */
export type RutaDisponible = {
  id: string;
  codigo: string;
  fecha: string;
  bloque: string;
  retiro_desde: string;
  retiro_hasta: string;
  entrega_hasta: string;
  zona: string;
  paquetes: number;
  paradas: number;
  km: number;
  minutos: number;
  volumen_l: number;
  peso_kg: number;
  pago_conductor_gs: number;
  tipo_minimo: string | null;
  prueba: boolean;
  primer_retiro: string | null;
  vehiculos: { id: string; nombre: string; motivo: string | null }[];
};

export type ParadaConductor = {
  orden: number;
  tipo: 'retiro' | 'entrega';
  envio_id?: string;
  estado?: 'pendiente' | 'hecha' | 'fallida' | 'devuelta' | 'no_retirado';
  envio_estado?: EstadoEnvioPe;
  telefono?: string | null;
  disponibilidad?: string;
  contenido?: string;
  codigo: string;
  lat: number;
  lng: number;
  direccion: string;
  ciudad: string;
  nombre: string;
  referencia: string;
  fragil: boolean;
  peso_kg: number;
};

export type MiRuta = Omit<RutaDisponible, 'vehiculos' | 'primer_retiro' | 'volumen_l' | 'peso_kg' | 'tipo_minimo'> & {
  estado: EstadoRutaPe;
  entrega_desde: string;
  vehiculo: string | null;
  iniciada_en?: string | null;
  lista: ParadaConductor[];
};

/** "08:00:00" → "08:00" */
export function hora(t: string | null | undefined) {
  return (t ?? '').slice(0, 5);
}

/** Minutos → "3 h 20 min" */
export function duracion(min: number) {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return h ? `${h} h${m ? ` ${m} min` : ''}` : `${m} min`;
}

// ── Tanda 5 (0062): liquidaciones, reserva y siniestros ──

export type EstadoLiquidacionPe = 'pendiente' | 'pagada' | 'anulada';
export const ESTADOS_LIQUIDACION_PE: Record<EstadoLiquidacionPe, { nombre: string; tono: Tono }> = {
  pendiente: { nombre: 'Para pagar', tono: 'alerta' },
  pagada: { nombre: 'Pagada', tono: 'ok' },
  anulada: { nombre: 'Anulada', tono: 'gris' },
};

export type LiquidacionPe = {
  id: string;
  codigo: string;
  conductor_id: string;
  desde: string;
  hasta: string;
  rutas: number;
  entregas: number;
  monto_gs: number;
  ajuste_gs: number;
  ajuste_motivo: string | null;
  total_gs: number;
  estado: EstadoLiquidacionPe;
  banco: string;
  cuenta_numero: string;
  cuenta_titular: string;
  cuenta_ci: string;
  referencia_banco: string | null;
  pagada_en: string | null;
  motivo_anulacion: string | null;
  prueba: boolean;
  creado_en: string;
};

export type MisCobros = {
  por_liquidar_gs: number;
  rutas_por_liquidar: number;
  pendiente_pago_gs: number;
  cobrado_gs: number;
  cuenta: string | null;
  rutas: { codigo: string; fecha: string; paquetes: number; pago_conductor_gs: number; liquidacion: string | null; estado_liquidacion: EstadoLiquidacionPe | null }[];
};

export const TIPOS_SINIESTRO: Record<string, string> = {
  extravio: 'Extravío',
  dano: 'Daño',
  robo: 'Robo',
  accidente: 'Accidente',
  faltante: 'Falta algo del contenido',
  otro: 'Otro',
};

export type EstadoSiniestroPe = 'abierto' | 'en_revision' | 'pagado' | 'rechazado';
export const ESTADOS_SINIESTRO_PE: Record<EstadoSiniestroPe, { nombre: string; tono: Tono }> = {
  abierto: { nombre: 'Abierto', tono: 'alerta' },
  en_revision: { nombre: 'En revisión', tono: 'violeta' },
  pagado: { nombre: 'Pagado', tono: 'ok' },
  rechazado: { nombre: 'Rechazado', tono: 'gris' },
};

export const ORIGEN_PAGO_SINIESTRO: Record<string, string> = {
  reserva: 'Reserva de contingencia',
  conductor: 'Descuento al conductor',
  seguro: 'Seguro',
  pasamanos: 'Pasamanos',
};

export type SiniestroPe = {
  id: string;
  codigo: string;
  envio_id: string;
  ruta_id: string | null;
  conductor_id: string | null;
  tipo: string;
  descripcion: string;
  monto_reclamado_gs: number;
  fotos: string[];
  reportado_por: 'comercio' | 'admin' | 'conductor';
  estado: EstadoSiniestroPe;
  resolucion: string | null;
  monto_pagado_gs: number;
  pagado_desde: string | null;
  referencia_pago: string | null;
  creado_en: string;
  cerrado_en: string | null;
};

export type Indicadores = {
  dias: number;
  entregados: number;
  fallidos: number;
  tasa_entrega: number | null;
  rutas: number;
  km_promedio: number;
  minutos_aceptacion: number;
  ingreso_gs: number;
  pago_conductores_gs: number;
  contribucion_gs: number;
  contribucion_paquete_gs: number | null;
  reserva_gs: number;
  siniestros_abiertos: number;
  siniestros_pagados_gs: number;
  liquidaciones_pendientes_gs: number;
  por_liquidar_gs: number;
};
