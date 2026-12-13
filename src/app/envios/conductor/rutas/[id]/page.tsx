import { notFound } from 'next/navigation';
import { requerirSesion } from '@/lib/sesion';
import { fecha as fmtFecha } from '@/lib/format';
import { ESTADOS_RUTA_PE, type MiRuta } from '@/lib/enviosPropios';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { Titulo } from '@/components/ui/Titulo';
import { AvisoPrueba } from '@/components/enviosPropios/AvisoPrueba';
import { RutaEnCurso } from './RutaEnCurso';

export const metadata = { title: 'Mi ruta · Pasamanos Envíos' };
export const dynamic = 'force-dynamic';

export default async function MiRutaPagina({ params }: { params: { id: string } }) {
  const { supabase, user } = await requerirSesion(`/envios/conductor/rutas/${params.id}`);
  const { data } = await supabase.rpc('pe_mis_rutas');
  const ruta = ((data ?? []) as MiRuta[]).find((r) => r.id === params.id);
  if (!ruta) notFound();
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <Titulo titulo={ruta.codigo} subtitulo={`${fmtFecha(ruta.fecha)} · ${ruta.bloque}${ruta.vehiculo ? ` · ${ruta.vehiculo}` : ''}`} volver="/envios/conductor/rutas" />
        <Etiqueta tono={ESTADOS_RUTA_PE[ruta.estado].tono}>{ESTADOS_RUTA_PE[ruta.estado].nombre}</Etiqueta>
      </div>
      {ruta.prueba && <div className="mb-4"><AvisoPrueba /></div>}
      {ruta.estado === 'finalizada' ? (
        <p className="tarjeta p-5 text-sm">Terminaste esta ruta. El pago se liquida con las demás rutas de la semana.</p>
      ) : (
        <RutaEnCurso ruta={ruta} usuarioId={user.id} />
      )}
    </>
  );
}
