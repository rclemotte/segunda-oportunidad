import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requerirAdmin } from '@/lib/sesion';
import type { ProductoMayorista } from '@/lib/mayoristas';
import { FormProducto } from '../FormProducto';

export const dynamic = 'force-dynamic';

export default async function EditarProductoMayorista({ params }: { params: { id: string } }) {
  const { supabase, user } = await requerirAdmin();
  const [{ data: p }, { data: costo }, { data: provs }] = await Promise.all([
    supabase.from('productos_mayoristas').select('*').eq('id', params.id).maybeSingle(),
    supabase.from('productos_mayoristas_costos').select('proveedor_id, costo_proveedor_gs').eq('producto_id', params.id).maybeSingle(),
    supabase.from('proveedores').select('id, nombre').order('nombre'),
  ]);
  if (!p) notFound();
  return (
    <div className="space-y-4">
      <Link href="/admin/mayoristas" className="text-sm font-bold text-violeta">← Mayoristas</Link>
      <h2 className="text-xl font-extrabold text-violeta">Editar producto mayorista</h2>
      <FormProducto usuarioId={user.id} inicial={p as ProductoMayorista} costo={costo ?? undefined} proveedores={provs ?? []} />
    </div>
  );
}
