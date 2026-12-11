import type { Entrega, EventoEntrega } from '@/lib/entregas';

export type PedidoLogistica = {
  id: string;
  estado: string;
  estado_desde: string;
  metodo_envio: string;
  envio_gs: number;
  subtotal_gs: number;
  guia: string | null;
  guia_estado?: string | null;
  horario_vendedor: string | null;
  horario_comprador: string | null;
  costo_envio_informado_gs: number | null;
  nota_logistica: string | null;
  creado_en: string;
  entregado_en: string | null;
  compra_numero: number;
  comprador_nombre: string;
  comprador_telefono: string;
  direccion: Partial<Record<CampoDireccion, string>>;
  vendedor_alias: string;
  vendedor_ciudad: string;
  vendedor_departamento: string | null;
  vendedor_nombre: string | null;
  vendedor_whatsapp: string | null;
  vendedor_direccion?: string | null;
  vendedor_referencia?: string | null;
  vendedor_ubicacion?: string | null;
  compra_id?: string;
  vendedor_id?: string;
  // 0037: confirmación de entrega
  vendedor_elegible?: boolean | null;
  entrega?: Entrega | null;
  codigo_intentos?: number | null;
  eventos?: EventoEntrega[];
  items: { titulo: string; talle: string; foto: string | null; precio_gs: number }[];
};

type CampoDireccion =
  | 'departamento'
  | 'ciudad'
  | 'barrio'
  | 'calle'
  | 'referencia'
  | 'sucursal'
  | 'sucursal_direccion'
  | 'sucursal_telefono'
  | 'recibe_nombre'
  | 'recibe_ci'
  | 'recibe_telefono'
  | 'ubicacion';
