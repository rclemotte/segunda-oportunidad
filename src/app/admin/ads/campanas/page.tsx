import Link from 'next/link';
import { requerirAdmin } from '@/lib/sesion';
import { ESTADOS_CAMPANA, type Campana, type EstadoCampana } from '@/lib/ads';
import { TarjetaCampana } from '../TarjetaCampana';
import { completarCampanas } from '../datos';

export const dynamic = 'force-dynamic';

const FILTROS: { id: string; nombre: string; estados: EstadoCampana[] }[] = [
  { id: 'curso', nombre: 'En curso', estados: ['en_revision', 'pendiente_pago', 'programada', 'activa', 'pausada'] },
  { id: 'revision', nombre: 'Por revisar', estados: ['en_revision'] },
  { id: 'pago', nombre: 'Esperando pago', estados: ['pendiente_pago'] },
  { id: 'borradores', nombre: 'Borradores', estados: ['borrador', 'rechazada'] },
  { id: 'cerradas', nombre: 'Terminadas', estados: ['finalizada', 'cancelada', 'suspendida'] },
];

export default async function CampanasAdmin({ searchParams }: { searchParams: { f?: string } }) {
  const { supabase } = await requerirAdmin();
  const filtro = FILTROS.find((f) => f.id === searchParams.f) ?? FILTROS[0];
  const { data } = await supabase.from('ads_campanas').select('*').in('estado', filtro.estados).order('desde', { ascending: true }).limit(200);
  const campanas = (data ?? []) as Campana[];
  const x = await completarCampanas(supabase, campanas);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {FILTROS.map((f) => (
          <Link key={f.id} href={`/admin/ads/campanas?f=${f.id}`} className={`chip ${f.id === filtro.id ? 'chip-activo' : ''}`}>{f.nombre}</Link>
        ))}
      </div>
      <p className="text-sm text-carbon-500">{campanas.length} campaña(s): {filtro.estados.map((e) => ESTADOS_CAMPANA[e].nombre.toLowerCase()).join(', ')}.</p>
      {campanas.length === 0 && <p className="tarjeta p-5 text-sm text-carbon-500">No hay campañas en este grupo.</p>}
      <div className="grid gap-3 lg:grid-cols-2">
        {campanas.map((c) => (
          <TarjetaCampana key={c.id} c={c} anunciante={x.anunciantes.get(c.anunciante_id)} espacio={x.espacios.get(c.espacio)} piezas={x.piezasDe(c.id)} prendas={x.prendasDe(c.id)} />
        ))}
      </div>
    </div>
  );
}
