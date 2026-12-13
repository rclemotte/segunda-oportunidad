import { notFound } from 'next/navigation';
import { requerirAdmin } from '@/lib/sesion';
import { FormEntidad, type EntidadForm } from '../FormEntidad';

export const dynamic = 'force-dynamic';

export default async function EditarEntidad({ params }: { params: { id: string } }) {
  const { supabase, user } = await requerirAdmin();
  const { data } = await supabase.from('entidades_financieras').select('*').eq('id', params.id).maybeSingle();
  if (!data) notFound();
  return <FormEntidad usuarioId={user.id} inicial={data as EntidadForm} />;
}
