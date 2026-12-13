import { requerirAdmin } from '@/lib/sesion';
import { FormEntidad } from '../FormEntidad';

export const dynamic = 'force-dynamic';

export default async function NuevaEntidad() {
  const { user } = await requerirAdmin();
  return <FormEntidad usuarioId={user.id} />;
}
