// Pasamanos Ads: utilidades del navegador y del servidor para medir sin datos personales.
// Tope de veces por persona y día: lo lleva una cookie del navegador.
// Formato: "AAAA-MM-DD|<campaña>:<veces>,<campaña>:<veces>". Se usa en el servidor y en el navegador.

export const COOKIE_VISTOS = 'pm_ads';
const MAX_CAMPANAS = 40;

/** Fecha de hoy en Paraguay (AAAA-MM-DD). */
export function hoyPy(d = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Asuncion', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

export function leerVistos(valor: string | undefined, hoy: string): Record<string, number> {
  if (!valor) return {};
  const [dia, lista] = decodeURIComponent(valor).split('|');
  if (dia !== hoy || !lista) return {};
  const vistos: Record<string, number> = {};
  for (const par of lista.split(',')) {
    const [id, n] = par.split(':');
    if (/^[0-9a-f-]{36}$/i.test(id) && /^\d{1,4}$/.test(n)) vistos[id] = Number(n);
  }
  return vistos;
}

export function sumarVistos(valor: string | undefined, hoy: string, campanas: string[]): string {
  const vistos = leerVistos(valor, hoy);
  for (const c of campanas) vistos[c] = (vistos[c] ?? 0) + 1;
  const lista = Object.entries(vistos)
    .slice(-MAX_CAMPANAS)
    .map(([id, n]) => `${id}:${n}`)
    .join(',');
  return `${hoy}|${lista}`;
}

/** Enlace medido de un anuncio: registra el clic (con antifraude) y lleva al destino. */
export function urlClic(pieza: string | undefined, destino: string): string {
  return pieza ? `/ir/anuncio/${pieza}` : destino;
}

/** Cookie con un identificador al azar del navegador, solo para el antifraude de Ads (no identifica a nadie). */
export const COOKIE_VISITANTE = 'pm_vid';

/** Robots y vistas previas de enlaces: no suman impresiones ni clics. */
export function esRobot(ua: string | null | undefined): boolean {
  return !ua || /bot|crawl|spider|slurp|facebookexternalhit|whatsapp|preview|headless|lighthouse|curl|wget|python|axios/i.test(ua);
}
