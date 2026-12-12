import { requerirSesion } from '@/lib/sesion';
import type { Proveedor } from '@/lib/lotes';

export async function miProveedor(siguiente = '/proveedor') {
  const s = await requerirSesion(siguiente);
  const { data } = await s.supabase.from('proveedores').select('*').eq('perfil_id', s.user.id).maybeSingle();
  return { ...s, proveedor: data as Proveedor | null };
}
