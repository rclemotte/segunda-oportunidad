import type { SupabaseClient } from '@supabase/supabase-js';
import { planVigente } from './catalogo';
import { calcularMetricas, metricasVacias, todasLasFilas, type MetricasVendedor, type PedidoVenta, type PrendaResumen, type Saldo } from './ventas';

export type FilaVendedor = {
  perfil_id: string;
  alias: string;
  ciudad: string;
  estado_kyc: string;
  plan: 'ninguno' | 'tienda' | 'premium';
  creado_en: string;
  m: MetricasVendedor;
};

type V = { perfil_id: string; alias: string; ciudad: string; estado_kyc: string; plan: string | null; plan_vence_en: string | null; creado_en: string };

/** Vendedores con sus métricas. `desde` limita las ventas al período (null = desde siempre). */
export async function vendedoresConMetricas(supabase: SupabaseClient, desde: string | null, vendedorId?: string): Promise<FilaVendedor[]> {
  const [vendedores, pedidos, prendas, saldos] = await Promise.all([
    todasLasFilas<V>((a, b) => {
      let q = supabase.from('vendedores').select('perfil_id, alias, ciudad, estado_kyc, plan, plan_vence_en, creado_en').order('alias').range(a, b);
      if (vendedorId) q = q.eq('perfil_id', vendedorId);
      return q;
    }),
    todasLasFilas<PedidoVenta>((a, b) => {
      let q = supabase.from('pedidos').select('vendedor_id, estado, subtotal_gs, comision_gs, creado_en, pedido_items(prenda_id)').order('creado_en').range(a, b);
      if (desde) q = q.gte('creado_en', desde);
      if (vendedorId) q = q.eq('vendedor_id', vendedorId);
      return q as unknown as PromiseLike<{ data: PedidoVenta[] | null; error: { message: string } | null }>;
    }),
    todasLasFilas<PrendaResumen>((a, b) => {
      let q = supabase.from('prendas').select('vendedor_id, estado, publicada_en').order('id').range(a, b);
      if (vendedorId) q = q.eq('vendedor_id', vendedorId);
      return q;
    }),
    todasLasFilas<Saldo>((a, b) => {
      let q = supabase.from('saldos_vendedor').select('*').order('vendedor_id').range(a, b);
      if (vendedorId) q = q.eq('vendedor_id', vendedorId);
      return q;
    }),
  ]);

  const metricas = calcularMetricas(pedidos, prendas, saldos);
  return vendedores.map((v) => ({
    perfil_id: v.perfil_id,
    alias: v.alias,
    ciudad: v.ciudad,
    estado_kyc: v.estado_kyc,
    plan: planVigente(v.plan, v.plan_vence_en),
    creado_en: v.creado_en,
    m: metricas.get(v.perfil_id) ?? metricasVacias(),
  }));
}

export const ORDENES = {
  monto: { nombre: 'Monto vendido', valor: (f: FilaVendedor) => f.m.montoGs },
  ventas: { nombre: 'Ventas', valor: (f: FilaVendedor) => f.m.ventas },
  comision: { nombre: 'Comisión', valor: (f: FilaVendedor) => f.m.comisionGs },
  activas: { nombre: 'Publicaciones activas', valor: (f: FilaVendedor) => f.m.activas },
  saldo: { nombre: 'Saldo a pagar', valor: (f: FilaVendedor) => f.m.disponibleGs + f.m.retenidoGs },
  reciente: { nombre: 'Última venta', valor: (f: FilaVendedor) => (f.m.ultimaVenta ? new Date(f.m.ultimaVenta).getTime() : 0) },
} as const;

export type Orden = keyof typeof ORDENES;

export function ordenar(filas: FilaVendedor[], orden: string | undefined): { orden: Orden; filas: FilaVendedor[] } {
  const o = (orden && orden in ORDENES ? orden : 'monto') as Orden;
  const val = ORDENES[o].valor;
  return { orden: o, filas: [...filas].sort((a, b) => val(b) - val(a) || a.alias.localeCompare(b.alias)) };
}
