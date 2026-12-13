import { esSocio, requerirAdmin } from '@/lib/sesion';
import { NavAdmin, SubPestanas } from './NavAdmin';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Admin' };

/** Admin: menú lateral con 6 grupos (en el celular, botón "☰ Secciones") y sub-pestañas arriba de cada página */
export default async function LayoutAdmin({ children }: { children: React.ReactNode }) {
  const { supabase } = await requerirAdmin();
  const socio = await esSocio(supabase);
  return (
    <div className="mx-auto w-full max-w-7xl px-4 pt-4 md:px-6 md:pt-8">
      <h1 className="mb-4 text-sm font-extrabold uppercase tracking-wide text-carbon-500">Administración</h1>
      <div className="md:grid md:grid-cols-[240px_minmax(0,1fr)] md:gap-8">
        <NavAdmin socio={socio} />
        <div className="mt-4 min-w-0 md:mt-0">
          <SubPestanas />
          {children}
        </div>
      </div>
    </div>
  );
}
