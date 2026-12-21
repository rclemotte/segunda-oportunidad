import { requerirSesion } from '@/lib/sesion';
import { Titulo } from '@/components/ui/Titulo';
import { limpiarPreferencias } from '@/lib/catalogo';
import { FormPreferencias } from './FormPreferencias';
import { formatearCedula } from '@/lib/cedula';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Mis talles e intereses' };

export default async function Preferencias() {
  const { perfil } = await requerirSesion('/cuenta/preferencias');
  return (
    <div className="contenedor max-w-xl pt-4 md:pt-8">
      <Titulo titulo="Mis datos y talles" subtitulo="Te mostramos primero lo que es de tu talle y cerca tuyo." volver="/cuenta" />
      {/* Cédula (0097): se confirma al registrarse o en la primera compra y queda fija */}
      <div className="tarjeta mb-4 p-4 text-sm">
        <span className="text-carbon-500">Número de cédula:</span>{' '}
        {perfil?.ci_numero ? (
          <>
            <b>{formatearCedula(perfil.ci_numero)}</b>
            <span className="mt-1 block text-[12px] text-carbon-500">Ya está confirmado. Si hay un error, escribinos y lo corregimos.</span>
          </>
        ) : (
          <span className="text-carbon-500">te lo pedimos una sola vez en tu próxima compra.</span>
        )}
      </div>
      <FormPreferencias
        departamento={perfil?.departamento ?? ''}
        ciudad={perfil?.ciudad ?? ''}
        fechaNacimiento={perfil?.fecha_nacimiento ?? ''}
        genero={perfil?.genero_origen === 'estimado' ? '' : perfil?.genero ?? ''}
        inicial={limpiarPreferencias(perfil)} />
    </div>
  );
}
