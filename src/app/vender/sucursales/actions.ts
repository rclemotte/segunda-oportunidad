'use server';

import { revalidatePath } from 'next/cache';
import { crearClienteServidor } from '@/lib/supabase/server';

function refrescar() {
  revalidatePath('/vender/sucursales');
  revalidatePath('/vender/caja');
  revalidatePath('/vender/inventario');
}

export async function guardarSucursal(d: {
  id: string | null;
  nombre: string;
  direccion: string;
  ciudad: string;
  telefono: string;
  activa: boolean;
}): Promise<{ error?: string }> {
  const supabase = crearClienteServidor();
  const { error } = await supabase.rpc('guardar_sucursal', {
    p_id: d.id,
    p_nombre: d.nombre,
    p_direccion: d.direccion,
    p_ciudad: d.ciudad,
    p_telefono: d.telefono,
    p_activa: d.activa,
  });
  refrescar();
  return { error: error?.message };
}

export async function guardarCasaCentral(nombre: string): Promise<{ error?: string }> {
  const supabase = crearClienteServidor();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: 'Tenés que iniciar sesión' };
  const limpio = nombre.trim().slice(0, 60) || 'Casa central';
  const { error } = await supabase.from('vendedores').update({ nombre_casa_central: limpio }).eq('perfil_id', user.id);
  refrescar();
  return { error: error?.message };
}

export async function transferirStock(prendaId: string, desde: string | null, hacia: string | null, cantidad: number): Promise<{ error?: string }> {
  const supabase = crearClienteServidor();
  const { error } = await supabase.rpc('transferir_stock', {
    p_prenda: prendaId,
    p_desde: desde || null,
    p_hacia: hacia || null,
    p_cantidad: Math.round(cantidad),
  });
  refrescar();
  return { error: error?.message };
}
