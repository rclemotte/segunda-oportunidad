import Link from 'next/link';
import { requerirAdmin } from '@/lib/sesion';
import { FormProducto } from '../FormProducto';

export const dynamic = 'force-dynamic';

export default async function NuevoProductoMayorista() {
  const { supabase, user } = await requerirAdmin();
  const { data } = await supabase.from('proveedores').select('id, nombre').order('nombre');
  return (
    <div className="space-y-4">
      <Link href="/admin/mayoristas" className="text-sm font-bold text-violeta">← Mayoristas</Link>
      <h2 className="text-xl font-extrabold text-violeta">Nuevo producto mayorista</h2>
      <FormProducto usuarioId={user.id} proveedores={data ?? []} />
    </div>
  );
}
