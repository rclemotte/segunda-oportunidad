import { gs } from '@/lib/format';
import { ESTADOS_NO_VENTA } from '@/lib/ventas';

/**
 * Pasamanos Multiplica, vista del vendedor: arma la lista de promociones, sus estadísticas y las sugerencias.
 * Solo lee: las reglas y los cálculos de los descuentos siguen en la base (0033, 0035, 0036, 0047).
 */

export type Herramienta = 'cantidad' | 'monto' | 'ofertas' | 'cupones';
export type EstadoPromo = 'activa' | 'programada' | 'pausada' | 'terminada' | 'agotada';

export const HERRAMIENTAS: { id: Herramienta; titulo: string; texto: string; href: string }[] = [
  { id: 'cantidad', titulo: 'Comprá más, ahorrá más', texto: 'Descuentos por cantidad de prendas en la misma compra.', href: '/vender/multiplica/cantidad' },
  { id: 'monto', titulo: 'Descuento por monto de compra', texto: 'Un % de descuento cuando el comprador alcanza un monto en tu tienda.', href: '/vender/multiplica/monto' },
  { id: 'ofertas', titulo: 'Ofertas flash y liquidación', texto: 'Descuentos por tiempo limitado o para liquidar stock.', href: '/vender/multiplica/ofertas' },
  { id: 'cupones', titulo: 'Cupones de tu tienda', texto: 'Creá códigos de descuento para compartir con tus clientes.', href: '/vender/multiplica/cupones' },
];

export type CampanaFila = {
  id: string;
  tipo: 'flash' | 'liquidacion';
  nombre: string;
  pct: number;
  desde: string | null;
  hasta: string | null;
  dias_min: number | null;
  prendas: string[] | null;
  activo: boolean;
  creado_en: string;
};

export type CuponFila = {
  id: string;
  codigo: string;
  tipo: 'pct' | 'monto';
  valor: number;
  minimo_gs: number;
  hasta: string | null;
  usos_max: number | null;
  solo_club: boolean;
  activo: boolean;
  creado_en: string;
  usos: number;
  // 0047 (pueden faltar si la migración no corrió)
  para?: 'todos' | 'primera_tienda' | 'recurrentes';
  compras_min?: number | null;
  /** "Para la próxima compra": no se usa, cada pedido entregado regala una copia personal */
  plantilla?: boolean;
  dias_validez?: number | null;
  emitir_desde_gs?: number | null;
  emitidos?: number;
};

/** Las columnas de `vendedores` que usan las promociones por cantidad y por monto */
export type ConfigTienda = Record<string, unknown>;

export type PedidoPromo = {
  id: string;
  estado: string;
  creado_en: string;
  subtotal_gs: number;
  aporte_pasamanos_gs: number;
  cupon_id: string | null;
  cupon_gs: number;
  cupon_pasamanos_gs: number;
  pedido_items: { prenda_id: string; titulo: string; foto: string | null; precio_gs: number; descuento_gs: number; descuento_monto_gs: number; campana_pct: number }[];
};

export type Resultado = { ventas: number; vendido: number; ahorro: number; prendas: number };

export type Promo = {
  /** 'cantidad', 'monto' o el id de la campaña o del cupón */
  id: string;
  clase: 'cantidad' | 'monto' | 'flash' | 'liquidacion' | 'cupon';
  herramienta: Herramienta;
  nombre: string;
  tipo: string;
  descuento: string;
  detalle: string;
  desde: string;
  hasta: string;
  estado: EstadoPromo;
  /** Encendida: el botón dice Pausar (una programada o terminada también puede estar encendida) */
  encendida: boolean;
  editar: string;
  /** Por qué no se puede borrar; vacío = se puede */
  sinBorrar: string;
  compartir: string | null;
  total: Resultado;
  mes: Resultado;
  usos?: { hechos: number; max: number | null };
};

export type Estadisticas = {
  actual: Resultado & { cupones: number };
  anterior: Resultado & { cupones: number };
  mejores: { id: string; titulo: string; foto: string | null; vendidas: number; monto: number }[];
};

const DIA = 86400_000;
export const DIAS_PERIODO = 30;
const num = (x: unknown) => Number(x) || 0;
const vacio = (): Resultado => ({ ventas: 0, vendido: 0, ahorro: 0, prendas: 0 });
const t = (iso: unknown) => (typeof iso === 'string' ? new Date(iso).getTime() : null);

/** yyyy-mm-dd en hora de Paraguay, para los campos de fecha */
export const diaPy = (x: unknown) => (typeof x === 'string' ? new Date(new Date(x).getTime() - 3 * 3600_000).toISOString().slice(0, 10) : '');
/** yyyy-mm-ddThh:mm en hora de Paraguay, para los campos de fecha y hora */
export const horaPy = (x: string) => new Date(new Date(x).getTime() - 3 * 3600_000).toISOString().slice(0, 16);

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
/** "20 dic 2026" o "20 dic 2026 · 18:00" */
function fechaTexto(iso: string, conHora = false) {
  const x = horaPy(iso);
  return `${Number(x.slice(8, 10))} ${MESES[Number(x.slice(5, 7)) - 1]} ${x.slice(0, 4)}${conHora ? ` · ${x.slice(11)}` : ''}`;
}

function estadoPorFechas(encendida: boolean, desde: number | null, hasta: number | null, ahora: number): EstadoPromo {
  if (hasta !== null && hasta <= ahora) return 'terminada';
  if (!encendida) return 'pausada';
  return desde !== null && desde > ahora ? 'programada' : 'activa';
}

/** Lo que dejó de pagar el comprador en una prenda por la campaña (su precio ya viene rebajado) */
const ahorroCampana = (i: PedidoPromo['pedido_items'][number]) => {
  const pct = num(i.campana_pct);
  return pct > 0 && pct < 100 ? Math.round((num(i.precio_gs) * pct) / (100 - pct)) : 0;
};

/** El cupón de la tienda (los que paga Pasamanos no cuentan como promoción del vendedor) */
const usoCupon = (p: PedidoPromo) => num(p.cupon_gs) > 0;

/** Qué campaña bajó el precio de esa prenda. Mismo orden que campana_prenda: mayor %, y la que vence primero. */
function campanaDe(p: PedidoPromo, i: PedidoPromo['pedido_items'][number], campanas: CampanaFila[]) {
  const cuando = new Date(p.creado_en).getTime();
  const posibles = campanas
    .filter((c) => {
      if (c.prendas?.length && !c.prendas.includes(i.prenda_id)) return false;
      if (c.tipo === 'flash') return t(c.desde)! <= cuando && t(c.hasta)! > cuando;
      return new Date(c.creado_en).getTime() <= cuando;
    })
    .sort((a, b) => num(b.pct) - num(a.pct) || (t(a.hasta) ?? Infinity) - (t(b.hasta) ?? Infinity));
  // Si después se editó el %, igual se la cuenta por fecha y prendas
  return posibles.find((c) => num(c.pct) === num(i.campana_pct)) ?? posibles[0];
}

type Bolsas = Map<string, { total: Resultado; mes: Resultado }>;

function sumar(bolsas: Bolsas, clave: string, r: Resultado, reciente: boolean) {
  const b = bolsas.get(clave) ?? { total: vacio(), mes: vacio() };
  for (const x of reciente ? [b.total, b.mes] : [b.total])
    (Object.keys(x) as (keyof Resultado)[]).forEach((k) => {
      x[k] += r[k];
    });
  bolsas.set(clave, b);
}

/** Resultados de cada promoción y de todas juntas. Venta = pago aprobado y sin cancelar; montos sin envío. */
export function calcularResultados(pedidos: PedidoPromo[], campanas: CampanaFila[], cuponesPersonales: Set<string>, ahora: number) {
  const bolsas: Bolsas = new Map();
  const actual = { ...vacio(), cupones: 0 };
  const anterior = { ...vacio(), cupones: 0 };
  const mejores = new Map<string, Estadisticas['mejores'][number]>();

  for (const p of pedidos) {
    if (ESTADOS_NO_VENTA.includes(p.estado)) continue;
    const hace = ahora - new Date(p.creado_en).getTime();
    const reciente = hace <= DIAS_PERIODO * DIA;
    const vendido = num(p.subtotal_gs);
    const items = p.pedido_items ?? [];
    let ahorro = 0;
    const promocionadas = new Set<string>();

    const conCantidad = items.filter((i) => num(i.descuento_gs) > 0);
    if (conCantidad.length) {
      // Si Pasamanos suma su aporte, el comprador también lo ahorra
      const a = conCantidad.reduce((s, i) => s + num(i.descuento_gs), 0) + num(p.aporte_pasamanos_gs);
      sumar(bolsas, 'cantidad', { ventas: 1, vendido, ahorro: a, prendas: items.length }, reciente);
      ahorro += a;
      conCantidad.forEach((i) => promocionadas.add(i.prenda_id));
    }

    const conMonto = items.filter((i) => num(i.descuento_monto_gs) > 0);
    if (conMonto.length) {
      const a = conMonto.reduce((s, i) => s + num(i.descuento_monto_gs), 0);
      sumar(bolsas, 'monto', { ventas: 1, vendido, ahorro: a, prendas: items.length }, reciente);
      ahorro += a;
      conMonto.forEach((i) => promocionadas.add(i.prenda_id));
    }

    const porCampana = new Map<string, Resultado>();
    for (const i of items.filter((x) => num(x.campana_pct) > 0)) {
      const a = ahorroCampana(i);
      ahorro += a;
      promocionadas.add(i.prenda_id);
      const c = campanaDe(p, i, campanas);
      if (!c) continue; // la campaña se borró: cuenta en el total y no en una promoción
      const r = porCampana.get(c.id) ?? { ...vacio(), ventas: 1 };
      r.vendido += num(i.precio_gs) - num(i.descuento_gs) - num(i.descuento_monto_gs);
      r.ahorro += a;
      r.prendas += 1;
      porCampana.set(c.id, r);
    }
    porCampana.forEach((r, id) => sumar(bolsas, id, r, reciente));

    if (usoCupon(p)) {
      const a = num(p.cupon_gs) + num(p.cupon_pasamanos_gs);
      const clave = p.cupon_id && cuponesPersonales.has(p.cupon_id) ? 'proxima' : p.cupon_id;
      if (clave) sumar(bolsas, clave, { ventas: 1, vendido, ahorro: a, prendas: items.length }, reciente);
      ahorro += a;
      items.forEach((i) => promocionadas.add(i.prenda_id));
    }

    if (!promocionadas.size) continue;
    const periodo = reciente ? actual : hace <= 2 * DIAS_PERIODO * DIA ? anterior : null;
    if (!periodo) continue;
    periodo.ventas += 1;
    periodo.vendido += vendido;
    periodo.ahorro += ahorro;
    periodo.prendas += promocionadas.size;
    if (usoCupon(p)) periodo.cupones += 1;
    if (!reciente) continue;
    for (const i of items.filter((x) => promocionadas.has(x.prenda_id))) {
      const m = mejores.get(i.prenda_id) ?? { id: i.prenda_id, titulo: i.titulo, foto: i.foto, vendidas: 0, monto: 0 };
      m.vendidas += 1;
      m.monto += num(i.precio_gs) - num(i.descuento_gs) - num(i.descuento_monto_gs);
      mejores.set(i.prenda_id, m);
    }
  }

  const estadisticas: Estadisticas = {
    actual,
    anterior,
    mejores: Array.from(mejores.values()).sort((a, b) => b.vendidas - a.vendidas || b.monto - a.monto).slice(0, 5),
  };
  return { bolsas, estadisticas };
}

const ORDEN: Record<EstadoPromo, number> = { activa: 0, programada: 1, pausada: 2, agotada: 3, terminada: 4 };

/** Todas las promociones cargadas por el vendedor, primero las que están corriendo. */
export function armarPromos(d: { v: ConfigTienda; permiteCantidad: boolean; campanas: CampanaFila[]; cupones: CuponFila[]; bolsas: Bolsas; tienda: string | null; ahora: number }): Promo[] {
  const { v, ahora } = d;
  const res = (clave: string) => d.bolsas.get(clave) ?? { total: vacio(), mes: vacio() };
  const compartir = (texto: string) => (d.tienda ? `https://wa.me/?text=${encodeURIComponent(`${texto} ${d.tienda}`)}` : null);
  const promos: Promo[] = [];

  const escalones = ([['2ª prenda', v.descuento_2_pct], ['3ª', v.descuento_3_pct], ['4ª y más', v.descuento_4_pct]] as const).filter(([, p]) => num(p) > 0);
  if (d.permiteCantidad && escalones.length) {
    const encendida = v.multiplica_activo !== false;
    const texto = escalones.map(([n, p]) => `${n} ${num(p)}%`).join(' · ');
    promos.push({
      id: 'cantidad', clase: 'cantidad', herramienta: 'cantidad', nombre: 'Comprá más, ahorrá más', tipo: 'Por cantidad de prendas', descuento: texto,
      detalle: num(v.multiplica_minimo_gs) ? `Compra mínima: ${gs(num(v.multiplica_minimo_gs))}` : 'Sin compra mínima',
      desde: v.multiplica_desde ? fechaTexto(v.multiplica_desde as string) : 'Sin fecha',
      hasta: v.multiplica_hasta ? fechaTexto(v.multiplica_hasta as string) : 'Sin vencimiento',
      estado: estadoPorFechas(encendida, t(v.multiplica_desde), t(v.multiplica_hasta), ahora), encendida,
      editar: '/vender/multiplica/cantidad', sinBorrar: 'Esta promoción es fija de tu tienda: si no la querés usar, pausala.',
      compartir: compartir(`Llevá más y ahorrá más en mi tienda: ${texto}.`), ...res('cantidad'),
    });
  }

  const tramos = [1, 2, 3].map((k) => ({ desde: num(v[`monto_${k}_desde_gs`]), pct: num(v[`monto_${k}_pct`]) })).filter((x) => x.desde > 0 && x.pct > 0);
  if (tramos.length) {
    const texto = tramos.map((x) => `${x.pct}% desde ${gs(x.desde)}`).join(' · ');
    promos.push({
      id: 'monto', clase: 'monto', herramienta: 'monto', nombre: 'Descuento por monto', tipo: 'Por monto de compra', descuento: texto,
      detalle: v.monto_acumula === true ? 'Se suma a tus otros descuentos' : 'No se suma a otros descuentos',
      desde: 'Sin fecha', hasta: 'Sin vencimiento', estado: v.monto_activo === true ? 'activa' : 'pausada', encendida: v.monto_activo === true,
      editar: '/vender/multiplica/monto', sinBorrar: 'Esta promoción es fija de tu tienda: si no la querés usar, pausala.',
      compartir: compartir(`Descuentos por monto de compra en mi tienda: ${texto}.`), ...res('monto'),
    });
  }

  for (const c of d.campanas) {
    const flash = c.tipo === 'flash';
    const donde = c.prendas?.length ? (c.prendas.length === 1 ? '1 prenda' : `${c.prendas.length} prendas`) : 'Toda la tienda';
    promos.push({
      id: c.id, clase: c.tipo, herramienta: 'ofertas', nombre: c.nombre || (flash ? 'Oferta flash' : 'Liquidación'), tipo: flash ? 'Oferta flash' : 'Liquidación',
      descuento: `${num(c.pct)}% de descuento`, detalle: flash ? donde : `${donde} · más de ${c.dias_min} días publicadas`,
      desde: fechaTexto(c.desde ?? c.creado_en, flash), hasta: c.hasta ? fechaTexto(c.hasta, flash) : 'Sin vencimiento',
      estado: estadoPorFechas(c.activo, t(c.desde), t(c.hasta), ahora), encendida: c.activo,
      editar: `/vender/multiplica/ofertas?editar=${c.id}`, sinBorrar: '',
      compartir: compartir(flash ? `Oferta flash: ${num(c.pct)}% de descuento en mi tienda hasta el ${fechaTexto(c.hasta!, true)}.` : `Liquidación: ${num(c.pct)}% de descuento en prendas de mi tienda.`),
      ...res(c.id),
    });
  }

  for (const c of d.cupones) {
    const valor = c.tipo === 'pct' ? `${num(c.valor)}% de descuento` : `${gs(num(c.valor))} de descuento`;
    const estado = estadoPorFechas(c.activo, null, t(c.hasta), ahora);
    const agotado = !!c.usos_max && c.usos >= c.usos_max;
    const partes = [
      c.minimo_gs ? `Compra mínima: ${gs(c.minimo_gs)}` : 'Sin compra mínima',
      c.para === 'primera_tienda' ? 'primera compra en tu tienda' : c.para === 'recurrentes' ? `clientas con ${c.compras_min ?? 1}+ compras` : '',
      c.solo_club ? 'solo socios del Club' : '',
      c.plantilla
        ? `se regala al entregar${c.emitir_desde_gs ? ` pedidos desde ${gs(c.emitir_desde_gs)}` : ''}, vale ${c.dias_validez ?? 30} días · ${c.emitidos ?? 0} regalados`
        : `usado ${c.usos}${c.usos_max ? ` de ${c.usos_max}` : ''} ${c.usos === 1 && !c.usos_max ? 'vez' : 'veces'}`,
    ];
    promos.push({
      id: c.id, clase: 'cupon', herramienta: 'cupones', nombre: c.plantilla ? 'Cupón para la próxima compra' : `Cupón ${c.codigo}`, tipo: 'Cupón',
      descuento: valor, detalle: partes.filter(Boolean).join(' · '),
      desde: fechaTexto(c.creado_en), hasta: c.hasta ? fechaTexto(c.hasta) : 'Sin vencimiento',
      estado: agotado && estado !== 'terminada' ? 'agotada' : estado, encendida: c.activo,
      editar: `/vender/multiplica/cupones?editar=${c.id}`,
      sinBorrar: c.usos > 0 ? 'Este cupón ya se usó en una compra: para no perder ese registro se pausa, no se borra.' : '',
      compartir: c.plantilla || estado !== 'activa' || agotado ? null : compartir(`Usá el cupón ${c.codigo} y llevate ${valor} en mi tienda${c.minimo_gs ? ` (compra mínima ${gs(c.minimo_gs)})` : ''}.`),
      ...res(c.plantilla ? 'proxima' : c.id), usos: c.plantilla ? undefined : { hechos: c.usos, max: c.usos_max },
    });
  }
  return promos.sort((a, b) => ORDEN[a.estado] - ORDEN[b.estado]);
}

/** Estado de cada herramienta: la mejor de sus promociones */
export function estadoHerramienta(promos: Promo[], h: Herramienta): 'activa' | 'programada' | 'inactiva' {
  const suyas = promos.filter((p) => p.herramienta === h);
  if (suyas.some((p) => p.estado === 'activa')) return 'activa';
  return suyas.some((p) => p.estado === 'programada') ? 'programada' : 'inactiva';
}

// ── Recomendaciones ───────────────────────────────────────────
export const LIQUIDAR = { dias: 45, pct: 15 };

export type PrendaMultiplica = {
  id: string;
  titulo: string;
  talle: string;
  precio_gs: number;
  fotos: string[];
  creado_en: string;
  multiplica?: boolean;
  descuento_pct?: number;
  campana_pct?: number | null;
};

/** Prendas a la venta hace más de 45 días, que nunca se vendieron y no tienen ya un descuento propio o de campaña. */
export function paraLiquidar(prendas: PrendaMultiplica[], pedidos: PedidoPromo[], campanas: CampanaFila[], ahora: number) {
  const vendidas = new Set(pedidos.filter((p) => p.estado !== 'cancelado').flatMap((p) => p.pedido_items.map((i) => i.prenda_id)));
  // Una flash programada no la tapa: dura horas y mientras tanto las prendas siguen sin moverse
  const enCampana = campanas.filter((c) => c.activo && c.tipo === 'liquidacion' && num(c.dias_min) <= LIQUIDAR.dias);
  return prendas.filter(
    (p) =>
      ahora - new Date(p.creado_en).getTime() > LIQUIDAR.dias * DIA &&
      !vendidas.has(p.id) &&
      !num(p.descuento_pct) &&
      !num(p.campana_pct) &&
      !enCampana.some((c) => !c.prendas?.length || c.prendas.includes(p.id)),
  );
}
