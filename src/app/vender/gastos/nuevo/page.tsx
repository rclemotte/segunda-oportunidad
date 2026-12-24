import { redirect } from 'next/navigation';
import { sesionCompras } from '@/lib/compras';
import { Titulo } from '@/components/ui/Titulo';
import { FormGasto } from '../FormGasto';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Registrar gasto' };

export default async function NuevoGasto() {
  const { supabase, user, incluido } = await sesionCompras('/vender/gastos/nuevo');
  if (!incluido) redirect('/vender/gastos');
  const [{ data: turno }, { data: previos }] = await Promise.all([
    supabase.from('caja_turnos').select('id').eq('vendedor_id', user.id).is('cerrada_en', null).maybeSingle(),
    supabase.from('gastos_tienda').select('concepto').eq('vendedor_id', user.id).is('empleado_id', null).order('creado_en', { ascending: false }).limit(200),
  ]);
  return (
    <div className="contenedor max-w-lg pt-4 md:pt-8">
      <Titulo titulo="Registrar gasto" volver="/vender/gastos" />
      <FormGasto usuarioId={user.id} cajaAbierta={!!turno} conceptos={Array.from(new Set((previos ?? []).map((p) => p.concepto as string))).slice(0, 30)} />
    </div>
  );
}
