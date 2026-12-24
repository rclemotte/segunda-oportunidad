import { redirect } from 'next/navigation';
import { debeCompra, sesionCompras, type Proveedor } from '@/lib/compras';
import { traerTodas } from '@/lib/panelVendedor';
import { Titulo } from '@/components/ui/Titulo';
import { ListaProveedores } from './ListaProveedores';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Proveedores' };

export default async function Proveedores() {
  const { supabase, user, incluido } = await sesionCompras('/vender/compras/proveedores');
  if (!incluido) redirect('/vender/compras');
  const [proveedores, compras] = await Promise.all([
    traerTodas<Proveedor>((a, b) => supabase.from('proveedores_tienda').select('id, nombre, telefono, ruc, notas').eq('vendedor_id', user.id).order('nombre').order('id').range(a, b)),
    traerTodas<{ proveedor_id: string; total_gs: number; pagado_gs: number; anulada_en: null }>((a, b) =>
      supabase.from('compras_mercaderia').select('proveedor_id, total_gs, pagado_gs, anulada_en').eq('vendedor_id', user.id).is('anulada_en', null).not('proveedor_id', 'is', null).order('id').range(a, b),
    ),
  ]);
  const filas = proveedores.map((p) => {
    const suyas = compras.filter((c) => c.proveedor_id === p.id);
    return { ...p, compras: suyas.length, comprado: suyas.reduce((s, c) => s + c.total_gs, 0), debe: suyas.reduce((s, c) => s + debeCompra(c), 0) };
  });
  return (
    <div className="contenedor max-w-lg pt-4 md:pt-8">
      <Titulo titulo="Proveedores" subtitulo="A quiénes les comprás mercadería" volver="/vender/compras" />
      <ListaProveedores proveedores={filas} />
    </div>
  );
}
