'use server';

import { revalidatePath } from 'next/cache';
import { crearClienteServidor } from '@/lib/supabase/server';

export async function informarEntrega(datos: {
  pedidoId: string;
  viajeId: string;
  enlace: string;
  entregadoEn: string | null;
  nota: string;
  archivos: string[];
}) {
  const supabase = crearClienteServidor();
  const { error } = await supabase.rpc('informar_entrega', {
    p_pedido: datos.pedidoId,
    p_viaje_id: datos.viajeId || null,
    p_enlace: datos.enlace || null,
    p_entregado_en: datos.entregadoEn,
    p_nota: datos.nota || null,
    p_archivos: datos.archivos,
  });
  revalidatePath('/vender', 'layout');
  return { error: error?.message };
}

export async function validarCodigo(pedidoId: string, codigo: string) {
  const supabase = crearClienteServidor();
  const { error } = await supabase.rpc('validar_codigo_entrega', { p_pedido: pedidoId, p_codigo: codigo });
  revalidatePath('/vender', 'layout');
  revalidatePath('/logistica');
  return { error: error?.message };
}

/** Paquete listo (0039): genera la solicitud de retiro para la transportadora. */
export async function paqueteListo(d: { pedidoId: string; paquetes: number; pesoKg: number; dimensiones: string; fotos: string[]; nota: string }) {
  const supabase = crearClienteServidor();
  const { error } = await supabase.rpc('paquete_listo', {
    p_pedido: d.pedidoId,
    p_paquetes: d.paquetes,
    p_peso_kg: d.pesoKg,
    p_dimensiones: d.dimensiones || null,
    p_fotos: d.fotos,
    p_nota: d.nota || null,
  });
  revalidatePath('/vender', 'layout');
  revalidatePath('/transportadora', 'layout');
  return { error: error?.message };
}
