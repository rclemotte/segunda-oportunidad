import { redirect } from 'next/navigation';
import { crearClienteServidor } from '@/lib/supabase/server';
import { FormNueva } from './FormNueva';

export const metadata = { title: 'Nueva contraseña' };
export const dynamic = 'force-dynamic';

export default async function ActualizarContrasena() {
  const supabase = crearClienteServidor();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/recuperar-contrasena?error=link');
  return <FormNueva email={user.email ?? ''} />;
}
