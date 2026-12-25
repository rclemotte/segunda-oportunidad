import { esSocio, requerirAdmin } from '@/lib/sesion';
import { NavAdmin, SubPestanas } from './NavAdmin';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Admin' };

/** Admin: menú lateral con 6 grupos (en el celular, barra inferior y botón "☰ Secciones") y sub-pestañas arriba de cada página */
export default async function LayoutAdmin({ children }: { children: React.ReactNode }) {
  const { supabase } = await requerirAdmin();
  const [socio, { count: pagos }] = await Promise.all([
    esSocio(supabase),
    supabase.from('compras').select('id', { count: 'exact', head: true }).eq('estado_pago', 'en_revision'),
  ]);
  return (
    <div className="mx-auto w-full max-w-7xl px-4 pt-4 md:px-6 md:pt-8">
      <p className="mb-4 hidden text-sm font-extrabold uppercase tracking-wide text-carbon-500 md:block">Administración</p>
      <div className="md:grid md:grid-cols-[240px_minmax(0,1fr)] md:gap-8">
        <NavAdmin socio={socio} pagos={pagos ?? 0} />
        <div className="min-w-0">
          <SubPestanas />
          {children}
        </div>
      </div>
    </div>
  );
}
