/** Pocas unidades: avisa para reponer */
export const STOCK_BAJO = 2;

/** Por qué cambió el stock (movimientos_stock.motivo) */
export const MOTIVOS_STOCK: Record<string, string> = {
  alta: 'Alta',
  ajuste: 'Ajuste',
  venta: 'Venta en Pasamanos',
  devolucion: 'Devolución',
  venta_local: 'Venta fuera de Pasamanos',
  compra: 'Compra a proveedor',
  anulacion_compra: 'Compra anulada',
};

export type MovimientoStock = { id: number; prenda_id: string; cantidad: number; stock_resultante: number; motivo: string; creado_en: string };
export type FilaInventario = {
  prenda_id: string;
  sku: string;
  costo_gs: number | null;
  /** Desde la migración 0106 */
  codigo_barras?: string;
  stock_minimo?: number | null;
  modelo_id?: string | null;
};
