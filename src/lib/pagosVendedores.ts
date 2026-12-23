import type { crearClienteServidor } from '@/lib/supabase/server';
import type { VentaLiq } from '@/lib/liquidacion';

export type CuentaCobro = {
  banco: string;
  tipo_cuenta: string;
  numero_cuenta: string;
  titular: string;
  ci_titular: string;
  verificada: boolean;
};

/** Lo que hay que transferirle hoy a un vendedor: total, a qué cuenta y por qué ventas. */
export type PagoVendedor = {
  vendedor_id: string;
  alias: string;
  nombre: string | null;
  whatsapp: string | null;
  aprobado: boolean;
  cuenta: CuentaCobro | null;
  /** Saldo disponible: es lo que registra "Ya le transferí" */
  total: number;
  /** Ventas entregadas que forman ese saldo */
  ventas: VentaLiq[];
};

/**
 * Pagos pendientes a vendedores. Solo para administradores: trae datos bancarios
 * (la RLS de cuentas_cobro y saldos_vendedor también lo limita).
 * `ventas` trae todas las ventas de los últimos 60 días con su estado de liquidación.
 */
export async function pagosAVendedores(supabase: ReturnType<typeof crearClienteServidor>) {
  const [saldos, liq] = await Promise.all([
    supabase.from('saldos_vendedor').select('vendedor_id, disponible_gs').gt('disponible_gs', 0).order('disponible_gs', { ascending: false }),
    supabase.rpc('liq_ventas', { p_vendedor: null, p_dias: 60 }),
  ]);
  const ventas = (liq.data ?? []) as VentaLiq[];
  const ids = (saldos.data ?? []).map((s) => s.vendedor_id as string);
  const vend = ids.length
    ? await supabase
        .from('vendedores')
        .select('perfil_id, alias, estado_kyc, vendedores_privado(nombre_completo, whatsapp), cuentas_cobro(banco, tipo_cuenta, numero_cuenta, titular, ci_titular, verificada)')
        .in('perfil_id', ids)
    : { data: [], error: null };
  const filas = (vend.data ?? []) as unknown as {
    perfil_id: string;
    alias: string;
    estado_kyc: string;
    vendedores_privado: { nombre_completo: string; whatsapp: string } | null;
    cuentas_cobro: CuentaCobro | null;
  }[];

  const pagos: PagoVendedor[] = (saldos.data ?? []).map((s) => {
    const v = filas.find((x) => x.perfil_id === s.vendedor_id);
    return {
      vendedor_id: s.vendedor_id,
      alias: v?.alias ?? 'Vendedor',
      nombre: v?.vendedores_privado?.nombre_completo ?? null,
      whatsapp: v?.vendedores_privado?.whatsapp ?? null,
      aprobado: v?.estado_kyc === 'aprobado',
      cuenta: v?.cuentas_cobro ?? null,
      total: Number(s.disponible_gs),
      ventas: ventas.filter((x) => x.vendedor_id === s.vendedor_id && x.estado === 'autorizada'),
    };
  });
  return { pagos, ventas, error: (saldos.error ?? liq.error ?? vend.error)?.message ?? null };
}
