import { requerirAdmin } from '@/lib/sesion';
import { Equipo, type Persona } from '@/components/envios/Equipo';

export const dynamic = 'force-dynamic';

export default async function TransportadorasAdmin() {
  const { supabase } = await requerirAdmin();
  const { data, error } = await supabase.rpc('tr_equipo', { p_transportadora: 'multienvios' });
  return (
    <section className="tarjeta max-w-3xl p-5">
      <h2 className="text-lg font-extrabold text-tinta">Transportadora · equipo con acceso al panel</h2>
      <p className="mb-3 mt-1 text-sm text-carbon-500">
        La persona se registra en pasamanos.com.py con su email y la agregás acá. Entra a <b>pasamanos.com.py/transportadora</b> y ve solo los envíos de la transportadora:
        datos de retiro y entrega, sin comisiones ni márgenes de Pasamanos. Más adelante se pueden sumar otras transportadoras.
      </p>
      {error ? <p className="text-sm text-error">{error.message} (¿corriste la migración 0039?)</p> : <Equipo personas={(data ?? []) as Persona[]} />}
    </section>
  );
}
