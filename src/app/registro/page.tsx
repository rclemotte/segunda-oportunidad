import { FormAcceso } from '../ingresar/FormAcceso';
import type { OpcionesPerfil } from '../ingresar/ElegirPerfil';
import { crearClienteServidor } from '@/lib/supabase/server';
import { cargarPlanes } from '@/lib/planes';
import { CODIGOS_PLAN, beneficiosPlan, diaMesPromo } from '@/lib/catalogo';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Crear cuenta' };

export default async function Registro({ searchParams }: { searchParams: { next?: string } }) {
  const supabase = crearClienteServidor();
  const [planes, { data: ajustes }] = await Promise.all([
    cargarPlanes(supabase),
    supabase.from('ajustes').select('clave, valor').in('clave', ['dias_suscripcion', 'dias_prueba']),
  ]);
  const a = Object.fromEntries((ajustes ?? []).map((x) => [x.clave, Number(x.valor)]));
  // Los planes que el admin dejó visibles (Admin → Planes), en su orden
  const opciones: OpcionesPerfil = {
    planes: CODIGOS_PLAN.map((c) => planes[c])
      .filter((p) => p.visible)
      .sort((x, y) => x.orden - y.orden)
      .map((p) => ({
        codigo: p.codigo,
        nombre: p.nombre,
        precio_gs: p.precio_gs,
        comision_pct: p.comision_pct,
        descripcion: p.descripcion,
        beneficios: beneficiosPlan(p),
        prueba: p.prueba,
        gratisHasta: p.gratis_vigente ? diaMesPromo(p.gratis_hasta) : null,
      })),
    diasSuscripcion: a.dias_suscripcion ?? 30,
    diasPrueba: a.dias_prueba ?? 15,
  };
  return <FormAcceso modo="registro" next={searchParams.next ?? '/'} opciones={opciones} />;
}
