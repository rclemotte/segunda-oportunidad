'use server';

import { revalidatePath } from 'next/cache';
import { crearClienteServidor } from '@/lib/supabase/server';

function refrescar() {
  revalidatePath('/vender');
  revalidatePath('/vender/cobranzas');
  revalidatePath('/vender/caja', 'layout');
  revalidatePath('/vender/clientes', 'layout');
}

export async function registrarCobro(ventaId: string, monto: number, medio: string, nota: string) {
  const supabase = crearClienteServidor();
  const { error } = await supabase.rpc('registrar_cobro', { p_venta: ventaId, p_monto_gs: Math.round(monto), p_medio_pago: medio, p_nota: nota });
  refrescar();
  return { error: error?.message };
}

export async function anularCobro(id: string) {
  const supabase = crearClienteServidor();
  const { error } = await supabase.rpc('anular_cobro', { p_cobro: id });
  refrescar();
  return { error: error?.message };
}

export async function marcarRecordada(cuotaId: string) {
  const supabase = crearClienteServidor();
  await supabase.rpc('marcar_cuota_recordada', { p_cuota: cuotaId });
  revalidatePath('/vender/cobranzas');
}
