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

export type BeneficioClub = {
  id: string;
  nombre: string;
  descripcion: string;
  tipo: 'pct' | 'monto';
  valor: number;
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

/** "10% OFF" o "Gs. 30.000 OFF", con "desde Gs. X" si hay compra mínima */
export function textoBeneficio(b: { tipo: string; valor: number; minimo_gs?: number | null }, conMinimo = true) {
  const v = b.tipo === 'pct' ? `${Number(b.valor).toLocaleString('es-PY')}% OFF` : `${gs(Number(b.valor))} OFF`;
  return conMinimo && Number(b.minimo_gs) > 0 ? `${v} desde ${gs(Number(b.minimo_gs))}` : v;
}

/** Estado que ve la tienda o el admin para un beneficio (con "programado" y "terminado" por fecha) */
export function estadoBeneficio(b: Pick<BeneficioClub, 'estado' | 'desde' | 'hasta'>, ahora = Date.now()) {
  if (b.estado === 'pendiente') return { texto: 'Esperando aprobación', clase: 'bg-lima text-violeta' };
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
export function simularVenta(d: { venta: number; multiplica: number; tipo: 'pct' | 'monto'; valor: number; minimo: number; tope: number; comisionPct: number }) {
  const despuesMultiplica = Math.max(0, Math.round(d.venta - d.multiplica));
  const alcanza = despuesMultiplica > 0 && despuesMultiplica >= d.minimo;
  let club = !alcanza ? 0 : d.tipo === 'pct' ? Math.round((despuesMultiplica * d.valor) / 100) : Math.min(d.valor, despuesMultiplica);
  if (d.tope > 0) club = Math.min(club, d.tope);
  const paga = despuesMultiplica - club;
  const comision = Math.round((paga * d.comisionPct) / 100);
  return { despuesMultiplica, alcanza, club, paga, comision, recibe: paga - comision };
}
