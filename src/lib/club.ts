// Pasamanos Club (0043): textos y cálculos compartidos entre la tienda, el admin y el comprador.
import { gs } from './format';

/** Versión de las condiciones del Club (src/legal/club-v1.0.md). Si cambia, subir también en 0043. */
export const CLUB_CONDICIONES_VERSION = '1.0';

export type EstadoClub = 'no_adherido' | 'pendiente' | 'aprobada' | 'rechazada' | 'suspendida' | 'activa' | 'vencida';

export const NOMBRE_ESTADO_CLUB: Record<EstadoClub, string> = {
  no_adherido: 'No adherida',
  pendiente: 'Solicitud pendiente',
  aprobada: 'Solicitud aprobada',
  rechazada: 'Solicitud rechazada',
  activa: 'Tienda Club activa',
  suspendida: 'Tienda Club suspendida',
  vencida: 'Membresía profesional vencida',
};

/** Tipos de beneficio: descuento sobre el precio (0043), envío que paga la tienda y acceso anticipado (0044), cashback en puntos (0046) */
export type TipoBeneficio = 'pct' | 'monto' | 'envio_gratis' | 'envio_fijo' | 'envio_pct' | 'anticipado' | 'cashback';
export const esEnvio = (t: string) => t.startsWith('envio');
export const esDescuento = (t: string) => t === 'pct' || t === 'monto';

export type BeneficioClub = {
  id: string;
  nombre: string;
  descripcion: string;
  tipo: TipoBeneficio;
  valor: number;
  metodos?: string[] | null;
  departamentos?: string[] | null;
  ciudades?: string[] | null;
  prendas: string[] | null;
  categorias: string[] | null;
  minimo_gs: number;
  tope_gs: number | null;
  desde: string | null;
  hasta: string | null;
  usos_max: number | null;
  por_comprador: number | null;
  presupuesto_gs: number | null;
  acumula_multiplica: boolean;
  acumula_individual: boolean;
  acumula_club: boolean;
  estado: 'activa' | 'pausada' | 'pendiente' | 'rechazada';
  aprobado: boolean;
  motivo: string;
  creado_en: string;
};

/** "10% OFF", "Gs. 30.000 OFF", "Envío gratis", "Envío a Gs. 10.000", "Acceso anticipado 24 h"; con "desde Gs. X" si hay compra mínima */
export function textoBeneficio(b: { tipo: string; valor: number; minimo_gs?: number | null }, conMinimo = true) {
  const n = Number(b.valor);
  const v =
    b.tipo === 'pct' ? `${n.toLocaleString('es-PY')}% OFF`
    : b.tipo === 'monto' ? `${gs(n)} OFF`
    : b.tipo === 'envio_gratis' ? 'Envío gratis'
    : b.tipo === 'envio_fijo' ? `Envío a ${gs(n)}`
    : b.tipo === 'envio_pct' ? `${n}% OFF en el envío`
    : b.tipo === 'cashback' ? `${n.toLocaleString('es-PY')}% en puntos`
    : `Acceso anticipado ${n} h`;
  return conMinimo && Number(b.minimo_gs) > 0 ? `${v} desde ${gs(Number(b.minimo_gs))}` : v;
}

/** Lo que paga la tienda por un envío con este beneficio (tarifa = precio de la forma de entrega) */
export function envioQuePagaLaTienda(tipo: string, valor: number, tarifa: number, tope = 0) {
  let x = tipo === 'envio_gratis' ? tarifa : tipo === 'envio_fijo' ? Math.max(0, tarifa - valor) : tipo === 'envio_pct' ? Math.round((tarifa * valor) / 100) : 0;
  if (tope > 0) x = Math.min(x, tope);
  return x;
}

/** "hasta el sáb 13/12, 18:00" en hora de Paraguay */
export function hastaCorto(iso: string) {
  return new Date(iso).toLocaleString('es-PY', { timeZone: 'America/Asuncion', weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

/** Estado que ve la tienda o el admin para un beneficio (con "programado" y "terminado" por fecha) */
export function estadoBeneficio(b: Pick<BeneficioClub, 'estado' | 'desde' | 'hasta'>, ahora = Date.now()) {
  if (b.estado === 'pendiente') return { texto: 'Esperando aprobación', clase: 'bg-lila text-violeta' };
  if (b.estado === 'rechazada') return { texto: 'No aprobado', clase: 'bg-error-bg text-error' };
  if (b.estado === 'pausada') return { texto: 'Pausado', clase: 'bg-carbon/10 text-carbon' };
  if (b.hasta && new Date(b.hasta).getTime() <= ahora) return { texto: 'Terminado', clase: 'bg-carbon/10 text-carbon' };
  if (b.desde && new Date(b.desde).getTime() > ahora) return { texto: 'Programado', clase: 'bg-lavanda text-violeta' };
  return { texto: 'Corriendo', clase: 'bg-ok-bg text-ok' };
}

/**
 * Simulación de una venta con un beneficio Club (lo que ve la tienda antes de publicarlo).
 * Mismo orden que la base: precio vigente → Multiplica → Club; la comisión va sobre lo que paga el comprador.
 */
export function simularVenta(d: { venta: number; multiplica: number; tipo: TipoBeneficio; valor: number; minimo: number; tope: number; comisionPct: number }) {
  const despuesMultiplica = Math.max(0, Math.round(d.venta - d.multiplica));
  const alcanza = despuesMultiplica > 0 && despuesMultiplica >= d.minimo;
  let club = !alcanza ? 0 : d.tipo === 'pct' ? Math.round((despuesMultiplica * d.valor) / 100) : Math.min(d.valor, despuesMultiplica);
  if (d.tope > 0) club = Math.min(club, d.tope);
  const paga = despuesMultiplica - club;
  const comision = Math.round((paga * d.comisionPct) / 100);
  return { despuesMultiplica, alcanza, club, paga, comision, recibe: paga - comision };
}

/** A qué se aplica un beneficio, en pocas palabras ("toda la tienda", "3 productos", "envíos a Central", "prendas nuevas") */
export function alcanceBeneficio(
  b: { tipo: string; prendas: number | string[] | null; categorias: string[] | null; departamentos?: string[] | null; ciudades?: string[] | null },
  nombreCategoria: (slug: string) => string,
) {
  const nProd = Array.isArray(b.prendas) ? b.prendas.length : Number(b.prendas) || 0;
  if (esEnvio(b.tipo)) {
    const donde = [...(b.departamentos ?? []), ...(b.ciudades ?? [])];
    return donde.length ? `envíos a ${donde.join(', ')}` : 'envíos a todo el país';
  }
  if (b.tipo === 'cashback') return 'toda la tienda';
  if (b.tipo === 'anticipado') return nProd ? `${nProd} productos` : b.categorias?.length ? `lo nuevo de ${b.categorias.map(nombreCategoria).join(', ')}` : 'prendas nuevas';
  return nProd ? `${nProd} productos` : b.categorias?.length ? b.categorias.map(nombreCategoria).join(', ') : 'toda la tienda';
}

/** Puntos Club (0046): 1 punto = Gs. 1. "12.500 pts" */
export const pts = (n: number) => `${Math.round(Number(n) || 0).toLocaleString('es-PY').replace(/,/g, '.')} pts`;
