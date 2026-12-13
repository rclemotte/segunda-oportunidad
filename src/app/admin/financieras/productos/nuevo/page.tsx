import { requerirAdmin } from '@/lib/sesion';
import { Aviso } from '@/components/ui/Aviso';
import { FormProducto } from '../FormProducto';

export const dynamic = 'force-dynamic';

export default async function NuevoProducto({ searchParams }: { searchParams: { entidad?: string } }) {
  const { supabase } = await requerirAdmin();
  const { data } = await supabase.from('entidades_financieras').select('id, nombre').order('nombre');
  const entidades = (data ?? []) as { id: string; nombre: string }[];
  if (!entidades.length) return <Aviso tipo="info">Primero cargá una entidad financiera en la pestaña Entidades financieras.</Aviso>;
  return <FormProducto entidades={entidades} entidadInicial={searchParams.entidad} />;
}
