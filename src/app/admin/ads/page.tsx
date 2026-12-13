import Link from 'next/link';
import { requerirAdmin } from '@/lib/sesion';
import { gs } from '@/lib/format';
import type { Campana } from '@/lib/ads';
import { Aviso } from '@/components/ui/Aviso';
import { Kpi } from '@/components/ui/Kpi';
import { TarjetaCampana } from './TarjetaCampana';
import { completarCampanas } from './datos';

export const dynamic = 'force-dynamic';

type Resumen = {
  anunciantes_pendientes: number;
  anunciantes_aprobados: number;
  campanas_revision: number;
  campanas_pago: number;
  campanas_programadas: number;
  campanas_activas: number;
  reservado_gs: number;
  activo: boolean;
};

export default async function AdsAdmin() {
  const { supabase } = await requerirAdmin();
  const { data: r, error } = await supabase.rpc('ads_resumen_admin');
  if (error) return <Aviso tipo="error">Falta correr la migración 0063 en Supabase ({error.message}).</Aviso>;
  const res = r as Resumen;
  const { data: cs } = await supabase.from('ads_campanas').select('*').eq('estado', 'en_revision').order('enviada_en');
  const revisar = (cs ?? []) as Campana[];
  const x = await completarCampanas(supabase, revisar);

  return (
    <div className="space-y-5">
      {!res.activo && <Aviso tipo="alerta">Pasamanos Ads está pausado: nadie puede crear campañas nuevas. Se activa en Parámetros.</Aviso>}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi titulo="Anuncios por revisar" valor={String(res.campanas_revision)} nota="Banners e imágenes" />
        <Kpi titulo="Anunciantes por aprobar" valor={String(res.anunciantes_pendientes)} nota={`${res.anunciantes_aprobados} aprobados`} />
        <Kpi titulo="Esperando el pago" valor={String(res.campanas_pago)} nota={`${gs(res.reservado_gs)} reservados`} />
        <Kpi titulo="Programadas / activas" valor={`${res.campanas_programadas} / ${res.campanas_activas}`} nota="El cobro y la activación llegan en la tanda 2" />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-extrabold text-tinta">Anuncios para revisar</h2>
        {res.anunciantes_pendientes > 0 && <Link href="/admin/ads/anunciantes" className="text-sm font-bold text-violeta underline">Hay {res.anunciantes_pendientes} anunciante(s) para aprobar</Link>}
      </div>
      {revisar.length === 0 && <p className="tarjeta p-5 text-sm text-carbon-500">No hay anuncios esperando revisión.</p>}
      <div className="grid gap-3 lg:grid-cols-2">
        {revisar.map((c) => (
          <TarjetaCampana key={c.id} c={c} anunciante={x.anunciantes.get(c.anunciante_id)} espacio={x.espacios.get(c.espacio)} piezas={x.piezasDe(c.id)} prendas={x.prendasDe(c.id)} />
        ))}
      </div>
      <p className="text-[13px] text-carbon-500">
        Patrocinar un producto, una tienda, un proveedor o un lote ya publicado se aprueba solo. Los banners siempre pasan por acá antes de que el anunciante pague.
      </p>
    </div>
  );
}
