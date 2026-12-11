import { redirect } from 'next/navigation';
import { requerirTransportadora } from '@/lib/sesion';
import { puede } from '@/lib/envios';
import { Equipo, type Persona } from '@/components/envios/Equipo';

export const dynamic = 'force-dynamic';

export default async function EquipoTransportadora() {
  const { supabase, subrol, interno } = await requerirTransportadora();
  if (interno) redirect('/admin/envios/transportadoras');
  if (!puede(subrol, 'equipo')) redirect('/transportadora');
  const { data, error } = await supabase.rpc('tr_equipo', { p_transportadora: null });
  return (
    <section className="tarjeta max-w-3xl p-5">
      <h2 className="mb-1 text-lg font-extrabold text-violeta">Equipo</h2>
      <p className="mb-3 text-sm text-carbon-500">Cada persona entra con su propia cuenta de Pasamanos y ve solo los envíos de tu empresa.</p>
      {error && <p className="text-sm text-error">{error.message}</p>}
      <Equipo personas={(data ?? []) as Persona[]} />
    </section>
  );
}
