import { hoyPy } from './ventaLocal';

// Mismos valores que los checks de 0107_gastos_empleados_finanzas.sql
export const CATEGORIAS_GASTO = [
  { v: 'sueldos', label: 'Sueldos y comisiones' },
  { v: 'alquiler', label: 'Alquiler' },
  { v: 'electricidad', label: 'Electricidad' },
  { v: 'agua', label: 'Agua' },
  { v: 'internet', label: 'Internet y teléfono' },
  { v: 'impuestos', label: 'Impuestos e IPS' },
  { v: 'publicidad', label: 'Publicidad' },
  { v: 'transporte', label: 'Transporte y logística' },
  { v: 'mantenimiento', label: 'Mantenimiento' },
  { v: 'materiales', label: 'Materiales y embalajes' },
  { v: 'otros', label: 'Varios' },
] as const;
export const nombreCategoriaGasto = (v: string) => CATEGORIAS_GASTO.find((c) => c.v === v)?.label ?? v;

export const REPETICIONES = [
  { v: '1', label: 'Cada mes' },
  { v: '2', label: 'Cada 2 meses' },
  { v: '3', label: 'Cada 3 meses' },
  { v: '6', label: 'Cada 6 meses' },
  { v: '12', label: 'Cada año' },
] as const;
export const nombreRepeticion = (meses: number) => REPETICIONES.find((r) => r.v === String(meses))?.label ?? '';

export type DetalleSueldo = { sueldo: number; comision: number; extra: number; descuento: number };
export type Gasto = {
  id: string;
  categoria: string;
  concepto: string;
  fecha: string;
  monto_gs: number;
  pagado_gs: number;
  vence_el: string | null;
  recurrente_id: string | null;
  empleado_id: string | null;
  anulado_en: string | null;
};
export const CAMPOS_GASTO = 'id, categoria, concepto, fecha, monto_gs, pagado_gs, vence_el, recurrente_id, empleado_id, anulado_en';
export const debeGasto = (g: { monto_gs: number; pagado_gs: number; anulado_en: string | null }) => (g.anulado_en ? 0 : g.monto_gs - g.pagado_gs);

export type Empleado = { id: string; nombre: string; cargo: string; telefono: string; sueldo_gs: number; comision_pct: number; dia_pago: number; ingreso: string; activo: boolean; notas: string };
export const CAMPOS_EMPLEADO = 'id, nombre, cargo, telefono, sueldo_gs, comision_pct, dia_pago, ingreso, activo, notas';

export const PESTANAS_FINANZAS = [
  { v: 'resumen', label: 'Resumen', href: '/vender/finanzas' },
  { v: 'gastos', label: 'Gastos', href: '/vender/gastos' },
  { v: 'empleados', label: 'Empleados', href: '/vender/empleados' },
];

/** Mes AAAA-MM válido, o el actual */
export const mesValido = (m?: string) => (m && /^20\d{2}-(0[1-9]|1[0-2])$/.test(m) ? m : hoyPy().slice(0, 7));
/** "2026-12" + 1 = "2027-01" */
export function sumarMeses(mes: string, n: number) {
  const d = new Date(`${mes}-01T12:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 7);
}
export function ultimoDia(mes: string) {
  const d = new Date(`${sumarMeses(mes, 1)}-01T12:00:00Z`);
  d.setUTCDate(0);
  return d.toISOString().slice(0, 10);
}
/** "Diciembre 2026" */
export function nombreMes(mes: string) {
  const t = new Date(`${mes.slice(0, 7)}-01T12:00:00Z`).toLocaleDateString('es-PY', { month: 'long', timeZone: 'UTC' });
  return `${t[0].toUpperCase()}${t.slice(1)} ${mes.slice(0, 4)}`;
}
export const diasHasta = (fecha: string) => Math.round((Date.parse(fecha) - Date.parse(hoyPy())) / 86400000);
