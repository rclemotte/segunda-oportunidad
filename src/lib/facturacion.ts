// Fase 4 · Facturación (ver 0015_sucursales_facturacion.sql)
export type DatosFiscales = {
  razon_social: string;
  ruc: string;
  nombre_fantasia: string;
  actividad: string;
  direccion: string;
  telefono: string;
  email: string;
};

export type Talonario = {
  id: string;
  sucursal_id: string | null;
  tipo: 'preimpreso' | 'autoimpresor';
  timbrado: string;
  vigencia_desde: string;
  vigencia_hasta: string;
  establecimiento: string;
  punto_expedicion: string;
  numero_desde: number;
  numero_hasta: number;
  proximo: number;
  activo: boolean;
};

export type Factura = {
  id: string;
  venta_id: string | null;
  sucursal_id: string | null;
  timbrado: string;
  vigencia_desde: string;
  vigencia_hasta: string;
  numero_completo: string;
  emisor_razon_social: string;
  emisor_ruc: string;
  emisor_direccion: string;
  emisor_telefono: string;
  emisor_actividad: string;
  cliente_razon_social: string;
  cliente_ruc: string;
  cliente_direccion: string;
  condicion: string;
  gravada_10_gs: number;
  gravada_5_gs: number;
  exenta_gs: number;
  iva_10_gs: number;
  iva_5_gs: number;
  total_gs: number;
  fecha: string;
  anulada_en: string | null;
  motivo_anulacion: string | null;
};

/** dd/mm/aaaa de una fecha 'aaaa-mm-dd' sin correrla por zona horaria */
export function fechaCorta(iso: string) {
  const [a, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}/${a}`;
}

const UNIDADES = ['', 'un', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once', 'doce', 'trece', 'catorce', 'quince', 'dieciséis', 'diecisiete', 'dieciocho', 'diecinueve', 'veinte', 'veintiún', 'veintidós', 'veintitrés', 'veinticuatro', 'veinticinco', 'veintiséis', 'veintisiete', 'veintiocho', 'veintinueve'];
const DECENAS = ['', '', '', 'treinta', 'cuarenta', 'cincuenta', 'sesenta', 'setenta', 'ochenta', 'noventa'];
const CENTENAS = ['', 'ciento', 'doscientos', 'trescientos', 'cuatrocientos', 'quinientos', 'seiscientos', 'setecientos', 'ochocientos', 'novecientos'];

function hasta999(n: number): string {
  if (n === 0) return '';
  if (n === 100) return 'cien';
  const c = Math.floor(n / 100);
  const r = n % 100;
  let t = '';
  if (r < 30) t = UNIDADES[r];
  else t = DECENAS[Math.floor(r / 10)] + (r % 10 ? ' y ' + UNIDADES[r % 10] : '');
  return [CENTENAS[c], t].filter(Boolean).join(' ');
}

/** Monto en letras para la factura: 155000 → "ciento cincuenta y cinco mil" */
export function enLetras(n: number): string {
  n = Math.round(n);
  if (n === 0) return 'cero';
  const millones = Math.floor(n / 1_000_000);
  const miles = Math.floor((n % 1_000_000) / 1000);
  const resto = n % 1000;
  const partes: string[] = [];
  if (millones) partes.push(millones === 1 ? 'un millón' : `${hasta999(millones)} millones`);
  if (miles) partes.push(miles === 1 ? 'mil' : `${hasta999(miles)} mil`);
  if (resto) partes.push(hasta999(resto));
  return partes.join(' ').replace(/ un$/, ' uno').replace(/^un$/, 'uno');
}
