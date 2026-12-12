import { redirect } from 'next/navigation';
import { Titulo } from '@/components/ui/Titulo';
import { FormProveedor } from '../FormProveedor';
import { miProveedor } from '../datos';

export default async function DatosProveedor() {
  const { proveedor } = await miProveedor('/proveedor/datos');
  if (!proveedor) redirect('/proveedor');
  return (
    <>
      <Titulo titulo="Mis datos de proveedor" volver="/proveedor" />
      <FormProveedor inicial={proveedor} textoBoton="Guardar cambios" />
    </>
  );
}
