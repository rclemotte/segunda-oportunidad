import { requerirSesion } from '@/lib/sesion';
import { Titulo } from '@/components/ui/Titulo';
import { limpiarPreferencias } from '@/lib/catalogo';
import { FormPreferencias } from './FormPreferencias';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Mis talles e intereses' };

export default async function Preferencias() {
  const { perfil } = await requerirSesion('/cuenta/preferencias');
  return (
    <div className="contenedor max-w-xl pt-4 md:pt-8">
      <Titulo titulo="Mis talles e intereses" subtitulo="Te mostramos primero lo que es de tu talle y cerca tuyo." volver="/cuenta" />
      <FormPreferencias departamento={perfil?.departamento ?? ''} ciudad={perfil?.ciudad ?? ''} inicial={limpiarPreferencias(perfil)} />
    </div>
  );
}
