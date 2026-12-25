import type { Semana } from '@/components/vendedor/VentasSemanales';

const DIA = 86400000;
const SEMANAS = 8;

const diaMes = (t: number) => {
  const [, mes, dia] = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Asuncion' }).format(new Date(t)).split('-');
  return `${Number(dia)}/${Number(mes)}`;
};

/** Agrupa las filas de las últimas 8 semanas para el gráfico semanal; `monto` es lo que mide cada barra. */
export function porSemanas<T>(filas: T[], ahora: number, cuando: (f: T) => string, monto: (f: T) => number): { recientes: T[]; semanas: Semana[] } {
  const inicio = ahora - SEMANAS * 7 * DIA;
  const recientes = filas.filter((f) => new Date(cuando(f)).getTime() >= inicio);
  const semanas = Array.from({ length: SEMANAS }, (_, i) => {
    const desde = inicio + i * 7 * DIA;
    const suyas = recientes.filter((f) => Math.min(SEMANAS - 1, Math.floor((new Date(cuando(f)).getTime() - inicio) / (7 * DIA))) === i);
    // Se nombran con el primer y el último día completo de esa semana
    return { monto: suyas.reduce((s, f) => s + monto(f), 0), ventas: suyas.length, desde: diaMes(desde + DIA), hasta: diaMes(desde + 7 * DIA) };
  });
  return { recientes, semanas };
}
