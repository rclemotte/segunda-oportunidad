/**
 * Calculadora del comerciante (spec §15). Simulación en pantalla: no guarda nada ni promete ganancias.
 * Supuestos: la financiación cubre mercadería + transporte; las cuotas son iguales; los gastos comerciales son
 * mensuales y se pagan mientras quede mercadería por vender; la comisión de venta es un % de lo que se vende.
 */
export type DatosCalculadora = {
  cantidad: number;          // productos que compra
  precio: number;            // precio de abastecimiento por unidad
  transporte: number;        // costo del envío de toda la compra
  reventa: number;           // precio estimado de reventa por unidad
  cuotas: number;            // 1 = contado
  interes_pct: number;       // costo total de la financiación, si tiene (0 = sin intereses)
  gastos_mes: number;        // gastos comerciales por mes
  comision_pct: number;      // comisión de venta (% sobre lo vendido)
  ventas_mes: number;        // productos que estima vender por mes
};

export type MesFlujo = { mes: number; vendidos: number; cobrado: number; gastos: number; cuota: number; neto: number; caja: number; stock: number };

export type ResultadoCalculadora = {
  inversion: number;            // mercadería + transporte
  financiado: number;           // inversión + costo de la financiación
  cuota: number;
  costo_unitario: number;       // con transporte
  neto_unidad: number;          // lo que deja cada venta después de la comisión
  facturacion: number;
  margen: number;               // facturación − comisiones − financiado − gastos del período de venta
  margen_pct: number;
  unidades_por_cuota: number | null;
  equilibrio_unidades: number | null;   // unidades a vender para recuperar lo financiado y los gastos
  meses_venta: number | null;
  stock_fin_cuotas: number;             // unidades que quedarían sin vender al pagar la última cuota
  valor_stock_fin_cuotas: number;       // ese saldo al costo unitario
  flujo: MesFlujo[];
  avisos: string[];
};

const MAX_MESES = 36;
const r = (n: number) => Math.round(n);

export function calcular(d: DatosCalculadora): ResultadoCalculadora {
  const cantidad = Math.max(0, Math.floor(d.cantidad));
  const cuotas = Math.max(1, Math.floor(d.cuotas));
  const ventasMes = Math.max(0, Math.floor(d.ventas_mes));
  const inversion = cantidad * d.precio + d.transporte;
  const financiado = inversion * (1 + Math.max(0, d.interes_pct) / 100);
  const cuota = financiado / cuotas;
  const costoUnitario = cantidad ? inversion / cantidad : 0;
  const netoUnidad = d.reventa * (1 - Math.max(0, d.comision_pct) / 100);
  const facturacion = cantidad * d.reventa;
  const mesesVenta = ventasMes > 0 ? Math.ceil(cantidad / ventasMes) : null;
  const gastosPeriodo = (mesesVenta ?? 0) * d.gastos_mes;
  const margen = cantidad * netoUnidad - financiado - gastosPeriodo;

  // Unidades que hay que vender para pagar una cuota (y los gastos del mes)
  const unidadesPorCuota = netoUnidad > 0 ? Math.ceil((cuota + d.gastos_mes) / netoUnidad) : null;
  // Punto de equilibrio: recuperar lo financiado y los gastos mientras se vende
  let equilibrio: number | null = null;
  if (netoUnidad > 0 && ventasMes > 0) {
    let acumulado = 0;
    let vendidas = 0;
    for (let m = 1; m <= Math.ceil(cantidad / ventasMes); m++) {
      const v = Math.min(ventasMes, cantidad - vendidas);
      for (let u = 0; u < v; u++) {
        vendidas++;
        acumulado += netoUnidad;
        if (equilibrio === null && acumulado >= financiado + m * d.gastos_mes) equilibrio = vendidas;
      }
    }
  } else if (netoUnidad > 0) {
    const e = Math.ceil(financiado / netoUnidad);
    equilibrio = e <= cantidad ? e : null;
  }
  if (equilibrio !== null && equilibrio > cantidad) equilibrio = null;

  const flujo: MesFlujo[] = [];
  const meses = Math.min(MAX_MESES, Math.max(cuotas, mesesVenta ?? cuotas));
  let stock = cantidad;
  let caja = 0;
  for (let m = 1; m <= meses; m++) {
    const vendidos = Math.min(ventasMes, stock);
    const gastos = stock > 0 ? d.gastos_mes : 0;
    stock -= vendidos;
    const cobrado = vendidos * netoUnidad;
    const c = m <= cuotas ? cuota : 0;
    const neto = cobrado - gastos - c;
    caja += neto;
    flujo.push({ mes: m, vendidos, cobrado: r(cobrado), gastos: r(gastos), cuota: r(c), neto: r(neto), caja: r(caja), stock });
  }
  const stockFinCuotas = flujo[cuotas - 1]?.stock ?? Math.max(0, cantidad - ventasMes * cuotas);

  const avisos: string[] = [];
  if (netoUnidad <= costoUnitario && cantidad > 0) avisos.push('Con estos precios cada venta deja menos de lo que cuesta el producto: revisá el precio de reventa.');
  if (cuotas > 1 && ventasMes > 0 && ventasMes * netoUnidad < cuota + d.gastos_mes)
    avisos.push(`Vendiendo ${ventasMes} por mes no llegás a cubrir la cuota y los gastos: necesitás vender ${unidadesPorCuota ?? '—'} por mes.`);
  if (flujo.some((f) => f.caja < 0)) avisos.push('En algún mes la caja queda en negativo: vas a necesitar plata propia para pagar la cuota ese mes.');
  if (mesesVenta && mesesVenta > MAX_MESES) avisos.push(`A ese ritmo tardarías ${mesesVenta} meses en vender todo; la tabla muestra los primeros ${MAX_MESES}.`);

  return {
    inversion: r(inversion),
    financiado: r(financiado),
    cuota: r(cuota),
    costo_unitario: r(costoUnitario),
    neto_unidad: r(netoUnidad),
    facturacion: r(facturacion),
    margen: r(margen),
    margen_pct: financiado > 0 ? Math.round((margen / financiado) * 1000) / 10 : 0,
    unidades_por_cuota: unidadesPorCuota,
    equilibrio_unidades: equilibrio,
    meses_venta: mesesVenta,
    stock_fin_cuotas: stockFinCuotas,
    valor_stock_fin_cuotas: r(stockFinCuotas * costoUnitario),
    flujo,
    avisos,
  };
}

/** Ejemplo de la spec §13: 100 camisas a Gs 36.000, envío Gs 120.000, reventa Gs 65.000, 12 cuotas */
export const EJEMPLO_CALCULADORA: DatosCalculadora = {
  cantidad: 100, precio: 36000, transporte: 120000, reventa: 65000, cuotas: 12, interes_pct: 0, gastos_mes: 0, comision_pct: 0, ventas_mes: 15,
};
