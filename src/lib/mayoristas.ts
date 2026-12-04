// Fase 3 · Mayoristas (ver 0013_mayoristas.sql)
export type ProductoMayorista = {
  id: string;
  titulo: string;
  descripcion: string;
  categoria: string;
  talles: string[];
  fotos: string[];
  precio_mayorista_gs: number;
  precio_sugerido_gs: number;
  stock: number;
  activo: boolean;
  creado_en: string;
};

export type PedidoMayorista = {
  id: string;
  numero: number;
  revendedor_id: string;
  producto_id: string;
  titulo: string;
  foto: string | null;
  talle: string;
  cantidad: number;
  precio_mayorista_gs: number;
  precio_venta_gs: number;
  envio_gs: number;
  ganancia_gs: number;
  total_cobrar_gs: number;
  cliente_nombre: string;
  cliente_telefono: string;
  direccion: string;
  ciudad: string;
  departamento: string;
  notas: string;
  estado: string;
  motivo: string | null;
  estado_desde: string;
  creado_en: string;
};

export const ESTADOS_MAYORISTA: Record<string, { nombre: string; tono: 'ok' | 'alerta' | 'error' | 'violeta' | 'gris' }> = {
  nuevo: { nombre: 'Nuevo', tono: 'alerta' },
  confirmado: { nombre: 'Preparando', tono: 'violeta' },
  en_camino: { nombre: 'En camino', tono: 'violeta' },
  entregado: { nombre: 'Entregado', tono: 'ok' },
  devuelto: { nombre: 'Devuelto', tono: 'error' },
  cancelado: { nombre: 'Cancelado', tono: 'gris' },
};

/** Próximos estados posibles (igual que avanzar_pedido_mayorista) */
export const SIGUIENTES: Record<string, { estado: string; label: string; peligro?: boolean }[]> = {
  nuevo: [{ estado: 'confirmado', label: 'Confirmar' }, { estado: 'cancelado', label: 'Cancelar', peligro: true }],
  confirmado: [{ estado: 'en_camino', label: 'Salió a entregar' }, { estado: 'cancelado', label: 'Cancelar', peligro: true }],
  en_camino: [{ estado: 'entregado', label: 'Entregado y cobrado' }, { estado: 'devuelto', label: 'Devuelto', peligro: true }],
};
