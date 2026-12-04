// Métricas de ventas por vendedor para el panel de admin.
// Se calculan en el servidor a partir de pedidos, prendas y movimientos (sin migración).

/** Un pedido cuenta como venta cuando el admin aprobó el pago y no se canceló. */
export const ESTADOS_NO_VENTA = ['pago_en_revision', 'cancelado'];

export const PERIODOS = [
  { valor: '7', nombre: '7 días', dias: 7 },
  { valor: '30', nombre: '30 días', dias: 30 },
  { valor: '90', nombre: '90 días', dias: 90 },
  { valor: 'todo', nombre: 'Todo', dias: null },
] as const;

export type Periodo = (typeof PERIODOS)[number]['valor'];

export function periodoDesde(valor: string | undefined): { periodo: Periodo; desde: string | null } {
  const p = PERIODOS.find((x) => x.valor === valor) ?? PERIODOS[1];
  return { periodo: p.valor, desde: p.dias ? new Date(Date.now() - p.dias * 86400000).toISOString() : null };
}

/** PostgREST devuelve como máximo 1000 filas por consulta: pedimos de a páginas. */
export async function todasLasFilas<T>(armar: (desde: number, hasta: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const pagina = 1000;
  const filas: T[] = [];
  for (let i = 0; ; i += pagina) {
    const { data, error } = await armar(i, i + pagina - 1);
    if (error) throw new Error(error.message);
    filas.push(...(data ?? []));
    if (!data || data.length < pagina) break;
  }
  return filas;
}

export type PedidoVenta = {
  vendedor_id: string;
  estado: string;
  subtotal_gs: number;
  comision_gs: number;
  creado_en: string;
  pedido_items: { prenda_id: string }[];
};

export type PrendaResumen = { vendedor_id: string; estado: string; publicada_en: string };

export type Saldo = { vendedor_id: string; retenido_gs: number; disponible_gs: number; pagado_gs: number };

export type MetricasVendedor = {
  ventas: number; // pedidos vendidos (pago aprobado, sin cancelar)
  prendasVendidas: number;
  montoGs: number; // precio de las prendas vendidas
  comisionGs: number; // lo que se queda Pasamanos
  netoGs: number; // lo que le toca al vendedor
  ticketGs: number;
  entregados: number;
  enCurso: number;
  cancelados: number;
  ultimaVenta: string | null;
  activas: number; // publicadas y vigentes (se ven en el catálogo)
  vencidas: number; // activas pero pasaron los días de su plan
  pausadas: number;
  totalPrendas: number;
  vendidasHistorico: number; // prendas vendidas desde siempre
  conversionPct: number | null; // vendidas / publicadas, desde siempre
  retenidoGs: number;
  disponibleGs: number;
  pagadoGs: number;
};

export function metricasVacias(): MetricasVendedor {
  return {
    ventas: 0, prendasVendidas: 0, montoGs: 0, comisionGs: 0, netoGs: 0, ticketGs: 0,
    entregados: 0, enCurso: 0, cancelados: 0, ultimaVenta: null,
    activas: 0, vencidas: 0, pausadas: 0, totalPrendas: 0, vendidasHistorico: 0, conversionPct: null,
    retenidoGs: 0, disponibleGs: 0, pagadoGs: 0,
  };
}

/**
 * Junta todo por vendedor. Los pedidos ya vienen filtrados por período;
 * las prendas y los saldos son la foto de hoy.
 */
export function calcularMetricas(pedidos: PedidoVenta[], prendas: PrendaResumen[], saldos: Saldo[]): Map<string, MetricasVendedor> {
  const m = new Map<string, MetricasVendedor>();
  const de = (id: string) => {
    let x = m.get(id);
    if (!x) m.set(id, (x = metricasVacias()));
    return x;
  };

  for (const p of pedidos) {
    const x = de(p.vendedor_id);
    if (p.estado === 'cancelado') { x.cancelados++; continue; }
    if (p.estado === 'pago_en_revision') continue;
    x.ventas++;
    x.prendasVendidas += p.pedido_items.length;
    x.montoGs += Number(p.subtotal_gs);
    x.comisionGs += Number(p.comision_gs);
    if (p.estado === 'entregado') x.entregados++;
    else x.enCurso++;
    if (!x.ultimaVenta || p.creado_en > x.ultimaVenta) x.ultimaVenta = p.creado_en;
  }

  for (const pr of prendas) {
    const x = de(pr.vendedor_id);
    if (pr.estado === 'retirada') continue;
    x.totalPrendas++;
    // `estado` viene de la vista catalogo: 'vencida' ya tiene en cuenta los días del plan
    if (pr.estado === 'vencida') x.vencidas++;
    else if (pr.estado === 'activa') x.activas++;
    else if (pr.estado === 'pausada') x.pausadas++;
    else if (pr.estado === 'vendida') x.vendidasHistorico++;
  }

  for (const s of saldos) {
    const x = de(s.vendedor_id);
    x.retenidoGs = Number(s.retenido_gs);
    x.disponibleGs = Number(s.disponible_gs);
    x.pagadoGs = Number(s.pagado_gs);
  }

  m.forEach((x) => {
    x.netoGs = x.montoGs - x.comisionGs;
    x.ticketGs = x.ventas ? Math.round(x.montoGs / x.ventas) : 0;
    x.conversionPct = x.totalPrendas ? Math.round((x.vendidasHistorico / x.totalPrendas) * 100) : null;
  });
  return m;
}
