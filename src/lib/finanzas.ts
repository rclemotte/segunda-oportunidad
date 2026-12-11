// Finanzas de los socios (0029): categorías y períodos de Admin → Finanzas.

export const CATEGORIAS_FINANZAS = [
  { valor: 'infraestructura', nombre: 'Infraestructura (Supabase, Vercel)' },
  { valor: 'dominio', nombre: 'Dominio y email' },
  { valor: 'publicidad', nombre: 'Publicidad y marketing' },
  { valor: 'empresa', nombre: 'Constitución y trámites de la empresa' },
  { valor: 'contador', nombre: 'Contador e impuestos' },
  { valor: 'diseno', nombre: 'Diseño y contenido' },
  { valor: 'logistica', nombre: 'Logística y envíos' },
  { valor: 'aporte', nombre: 'Aporte de capital de un socio' },
  { valor: 'venta', nombre: 'Ingreso por ventas o comisiones' },
  { valor: 'otros', nombre: 'Otros' },
] as const;

export function nombreCategoria(valor: string): string {
  return CATEGORIAS_FINANZAS.find((c) => c.valor === valor)?.nombre ?? valor;
}

/** Quién pagó o recibió cuando no fue un socio en persona. */
export const CAJA = 'Pasamanos';

export type Movimiento = {
  id: string;
  fecha: string; // YYYY-MM-DD
  tipo: 'ingreso' | 'egreso';
  categoria: string;
  concepto: string;
  monto_gs: number;
  monto_usd: number | null;
  cambio_gs: number | null;
  persona: string;
  nota: string;
  frecuencia: 'unica' | 'mensual';
  comprobante_path: string | null;
  creado_en: string;
};

export const PERIODOS_FINANZAS = [
  { valor: 'mes', nombre: 'Este mes' },
  { valor: 'mes-anterior', nombre: 'Mes pasado' },
  { valor: 'anio', nombre: 'Este año' },
  { valor: 'todo', nombre: 'Todo' },
] as const;

export type PeriodoFinanzas = (typeof PERIODOS_FINANZAS)[number]['valor'];

/** Hoy en Asunción como YYYY-MM-DD. */
export function hoyAsuncion(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Asuncion' }).format(new Date());
}

/** Rango de fechas [desde, hasta) en YYYY-MM-DD; null = sin límite. */
export function rangoPeriodo(valor: string | undefined): { periodo: PeriodoFinanzas; desde: string | null; hasta: string | null } {
  const periodo = (PERIODOS_FINANZAS.find((p) => p.valor === valor)?.valor ?? 'todo') as PeriodoFinanzas;
  const [a, m] = hoyAsuncion().split('-').map(Number);
  const f = (anio: number, mes: number) => {
    const d = new Date(Date.UTC(anio, mes - 1, 1));
    return d.toISOString().slice(0, 10);
  };
  if (periodo === 'mes') return { periodo, desde: f(a, m), hasta: f(a, m + 1) };
  if (periodo === 'mes-anterior') return { periodo, desde: f(a, m - 1), hasta: f(a, m) };
  if (periodo === 'anio') return { periodo, desde: f(a, 1), hasta: f(a + 1, 1) };
  return { periodo, desde: null, hasta: null };
}

/** Gastos mensuales: el último de cada concepto, y si ya se cargó en el mes actual. */
export function gastosMensuales(movs: Movimiento[], hoy: string) {
  const mes = hoy.slice(0, 7);
  const porConcepto = new Map<string, { ultimo: Movimiento; esteMes: boolean }>();
  for (const m of movs) {
    if (m.frecuencia !== 'mensual' || m.tipo !== 'egreso') continue;
    const k = m.concepto.trim().toLowerCase().replace(/\s*\(mes \d+\)\s*$/, '');
    const r = porConcepto.get(k);
    const esteMes = m.fecha.slice(0, 7) === mes;
    if (!r) porConcepto.set(k, { ultimo: m, esteMes });
    else {
      if (m.fecha > r.ultimo.fecha) r.ultimo = m;
      r.esteMes ||= esteMes;
    }
  }
  const lista = [...porConcepto.values()];
  return { lista, totalMes: lista.reduce((s, r) => s + r.ultimo.monto_gs, 0), pendientes: lista.filter((r) => !r.esteMes).map((r) => r.ultimo) };
}

/** Totales por persona: cuánto puso (egresos que pagó) y cuánto cobró (ingresos que recibió). */
export function resumenPorPersona(movs: Movimiento[], personas: string[]) {
  const mapa = new Map<string, { puso: number; cobro: number }>();
  for (const p of personas) mapa.set(p, { puso: 0, cobro: 0 });
  for (const mv of movs) {
    const r = mapa.get(mv.persona) ?? { puso: 0, cobro: 0 };
    if (mv.tipo === 'egreso') r.puso += mv.monto_gs;
    else r.cobro += mv.monto_gs;
    mapa.set(mv.persona, r);
  }
  return [...mapa.entries()].map(([persona, r]) => ({ persona, ...r }));
}
