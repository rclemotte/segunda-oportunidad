import { FormRecuperar } from './FormRecuperar';

export const metadata = { title: 'Recuperar contraseña' };

export default function RecuperarContrasena({ searchParams }: { searchParams: { error?: string } }) {
  return <FormRecuperar linkVencido={searchParams.error === 'link'} />;
}
