import { requerirSesion } from '@/lib/sesion';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Proveedores mayoristas' };

export default async function LayoutProveedor({ children }: { children: React.ReactNode }) {
  await requerirSesion('/proveedor');
  return <div className="contenedor max-w-5xl pt-4 md:pt-8">{children}</div>;
}
