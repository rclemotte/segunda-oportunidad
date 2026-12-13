import { requerirAdmin } from '@/lib/sesion';
import { Aviso } from '@/components/ui/Aviso';
import { FormPromo } from '../FormPromo';
import { cargarOpciones } from '../opciones';

export const dynamic = 'force-dynamic';

export default async function NuevaPromo({ searchParams }: { searchParams: { entidad?: string } }) {
  const { supabase } = await requerirAdmin();
  const { entidades, tiendas, error } = await cargarOpciones(supabase);
  if (error) return <Aviso tipo="alerta">Falta correr la migración 0053 en Supabase. ({error})</Aviso>;
  if (!entidades.length) return <Aviso tipo="info">Primero cargá una entidad financiera en la pestaña Entidades financieras.</Aviso>;
  return <FormPromo entidades={entidades} tiendas={tiendas} entidadInicial={searchParams.entidad} />;
}
