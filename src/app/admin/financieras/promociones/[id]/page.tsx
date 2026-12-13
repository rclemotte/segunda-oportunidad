import { notFound } from 'next/navigation';
import { requerirAdmin } from '@/lib/sesion';
import { FormPromo, type PromoForm } from '../FormPromo';
import { cargarOpciones } from '../opciones';

export const dynamic = 'force-dynamic';

export default async function EditarPromo({ params }: { params: { id: string } }) {
  const { supabase } = await requerirAdmin();
  const [{ data }, { entidades, tiendas }] = await Promise.all([
    supabase.from('promociones_bancarias').select('*').eq('id', params.id).maybeSingle(),
    cargarOpciones(supabase),
  ]);
  if (!data) notFound();
  return <FormPromo inicial={data as PromoForm} entidades={entidades} tiendas={tiendas} />;
}
