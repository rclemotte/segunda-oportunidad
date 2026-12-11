import { requerirAdmin } from '@/lib/sesion';
import { EditorSucursales, type SucursalAdmin } from './EditorSucursales';

export const dynamic = 'force-dynamic';

export default async function SucursalesAdmin() {
  const { supabase } = await requerirAdmin();
  const { data, error } = await supabase.from('sucursales_envio').select('*').order('orden');
  if (error) return <p className="text-sm text-error">{error.message} (¿corriste la migración 0039?)</p>;
  return <EditorSucursales sucursales={(data ?? []) as SucursalAdmin[]} />;
}
