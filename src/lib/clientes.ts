import type { SupabaseClient } from '@supabase/supabase-js';
import { traerTodas } from './panelVendedor';

/** Cada cliente con sus compras y sus próximas fechas (clientes_crm, 0108) */
export type ClienteCrm = {
  id: string;
  nombre: string;
  telefono: string;
  ciudad: string;
  creado_en: string;
  talles_ropa: string[];
  talles_calzado: string[];
  preferencias: string[];
  acepta_promos: boolean;
  compras: number;
  total_gs: number;
  ultima: string | null;
  debe_gs: number;
  dias_cumple: number | null;
  fecha_nombre: string | null;
  dias_fecha: number | null;
  /** Ya se lo saludó en los últimos 10 días */
  saludado: boolean;
  inactivo: boolean;
  /** Última vez que se le mandó una promo o un "te extrañamos" */
  contactado_en: string | null;
};
export type ResumenClientes = { fechas_hoy: number; fechas_semana: number; inactivos: number };
export type MotivoContacto = 'cumple' | 'fecha' | 'inactivo' | 'promo';
export type FechaEspecial = { nombre: string; dia: string };

export const DIAS_AVISO = 7;
export const GUSTOS = ['Vestidos', 'Jeans', 'Remeras', 'Abrigos', 'Deportivo', 'Calzados', 'Carteras', 'Accesorios', 'Ropa de fiesta', 'Ropa de bebé', 'Talles grandes', 'Marcas', 'Ofertas'];
export const TALLES_ZAPATO = Array.from({ length: 13 }, (_, i) => String(34 + i));

/** null si la 0108 no corrió */
export async function cargarClientes(supabase: SupabaseClient): Promise<ClienteCrm[] | null> {
  const prueba = await supabase.rpc('clientes_crm').limit(1);
  if (prueba.error) return null;
  if (!prueba.data?.length) return [];
  return traerTodas<ClienteCrm>((a, b) => supabase.rpc('clientes_crm').order('nombre').order('id').range(a, b));
}

/** Lo que se acerca: el cumpleaños o la otra fecha, lo que caiga antes (dentro de la semana) */
export function proximaFecha(c: ClienteCrm): { motivo: 'cumple' | 'fecha'; nombre: string; dias: number } | null {
  const cumple = c.dias_cumple !== null && c.dias_cumple <= DIAS_AVISO ? { motivo: 'cumple' as const, nombre: 'Cumpleaños', dias: c.dias_cumple } : null;
  const otra = c.dias_fecha !== null && c.dias_fecha <= DIAS_AVISO ? { motivo: 'fecha' as const, nombre: c.fecha_nombre ?? 'Fecha especial', dias: c.dias_fecha } : null;
  if (cumple && otra) return otra.dias < cumple.dias ? otra : cumple;
  return cumple ?? otra;
}

export const enDias = (n: number) => (n === 0 ? 'hoy' : n === 1 ? 'mañana' : `en ${n} días`);

export const primerNombre = (nombre: string) => nombre.trim().split(/\s+/)[0];

export function textoSaludo(motivo: MotivoContacto, nombre: string, tienda: string, dias = 0) {
  const n = primerNombre(nombre);
  if (motivo === 'cumple') return dias === 0 ? `¡Feliz cumpleaños, ${n}! Te saludamos de ${tienda}. ¡Que tengas un lindo día!` : `¡Hola ${n}! Se acerca tu cumpleaños y te queríamos saludar de ${tienda}. Si querés estrenar algo, escribinos y te mostramos lo que hay.`;
  if (motivo === 'fecha') return `¡Hola ${n}! Sabemos que ${dias === 0 ? 'hoy es una' : 'se acerca una'} fecha especial y te saludamos de ${tienda}. Si buscás algo para regalar o estrenar, escribinos.`;
  return `Hola ${n}, ¿cómo estás? Te escribimos de ${tienda}. Hace un tiempo que no te vemos. ¿Querés que te mostremos lo que tenemos ahora?`;
}

/** '03-15' → "15 de marzo" */
export function diaDelAnio(md: string) {
  return new Date(`2024-${md}T12:00:00Z`).toLocaleDateString('es-PY', { day: 'numeric', month: 'long', timeZone: 'UTC' });
}
