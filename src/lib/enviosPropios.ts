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
