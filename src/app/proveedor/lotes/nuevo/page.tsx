import { redirect } from 'next/navigation';
import { Titulo } from '@/components/ui/Titulo';
import { FormLote } from '../FormLote';
import { miProveedor } from '../../datos';

export default async function NuevoLote() {
  const { user, proveedor } = await miProveedor('/proveedor/lotes/nuevo');
  if (proveedor?.estado !== 'aprobado') redirect('/proveedor');
  return (
    <>
      <Titulo titulo="Nuevo lote" volver="/proveedor" />
      <FormLote usuarioId={user.id} />
    </>
  );
}
