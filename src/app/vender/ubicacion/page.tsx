import { redirect } from 'next/navigation';
import { requerirSesion } from '@/lib/sesion';
import { Aviso } from '@/components/ui/Aviso';
import { Titulo } from '@/components/ui/Titulo';
import { FormUbicacion } from './FormUbicacion';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Ubicación de retiro' };

/** Vender → Ubicación de retiro: solo el pin, la dirección y los horarios (sin los 3 pasos de Mis datos). */
export default async function UbicacionRetiro({ searchParams }: { searchParams: { volver?: string } }) {
  const { supabase, user } = await requerirSesion('/vender/ubicacion');
  const [{ data: v }, { data: p }] = await Promise.all([
    supabase.from('vendedores').select('perfil_id').eq('perfil_id', user.id).maybeSingle(),
    supabase.from('vendedores_privado').select('*').eq('perfil_id', user.id).maybeSingle(),
  ]);
  if (!v || !p) redirect('/vender');
  const volver = searchParams.volver?.startsWith('/vender') ? searchParams.volver : '/vender';
  const tiene = p.lat_retiro != null && p.lng_retiro != null;

  return (
    <div className="contenedor max-w-2xl pt-4 md:pt-8">
      <Titulo titulo="¿Dónde retiramos tus ventas?" subtitulo="Lleva un minuto" volver={volver} />
      <div className="mb-4">
        {tiene ? (
          <Aviso tipo="ok">Ya tenemos tu ubicación. Si te mudaste o cambiaste de local, corregí el pin y guardá.</Aviso>
        ) : (
          <Aviso tipo="alerta" titulo="Te falta marcar tu ubicación">
            Sin el punto en el mapa, los compradores que están cerca de vos no pueden elegir Moto Bolt, Uber Envíos ni Entrega en mano, y la transportadora no
            sabe dónde pasar a buscar tus ventas. Marcala una vez y listo.
          </Aviso>
        )}
      </div>
      <FormUbicacion
        volver={volver}
        inicial={{
          lat: p.lat_retiro != null ? Number(p.lat_retiro) : null,
          lng: p.lng_retiro != null ? Number(p.lng_retiro) : null,
          link: p.ubicacion_retiro ?? '',
          direccion: p.direccion_retiro ?? '',
          referencia: p.referencia_retiro ?? '',
          horarios: p.horarios_retiro ?? '',
        }}
      />
    </div>
  );
}
