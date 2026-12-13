import Link from 'next/link';
import { requerirAdmin } from '@/lib/sesion';
import { fecha } from '@/lib/format';
import { urlFoto } from '@/lib/storage';
import { Aviso } from '@/components/ui/Aviso';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { INTEGRACION, TIPOS_ENTIDAD } from '@/lib/financieras';
import { estadoEntidad } from './actions';

export const dynamic = 'force-dynamic';

type Entidad = {
  id: string; nombre: string; tipo: string; logo_path: string | null; logo_autorizado: boolean; tarjetas: string[]; procesadoras: string[];
  convenio_desde: string | null; convenio_hasta: string | null; costo_procesamiento_pct: number; costo_financiero_pct: number;
  acreditacion_dias: number; integracion: string; estado: string; contacto_nombre: string;
  promociones_bancarias: { estado: string }[];
};

/** Admin → Entidades financieras (0053): bancos, cooperativas, procesadoras… sin exclusividad con ninguna */
export default async function EntidadesAdmin() {
  const { supabase } = await requerirAdmin();
  const { data, error } = await supabase
    .from('entidades_financieras')
    .select('*, promociones_bancarias(estado)')
    .order('estado')
    .order('nombre');
  if (error) return <Aviso tipo="alerta">Falta correr la migración 0053 en Supabase. ({error.message})</Aviso>;
  const entidades = (data ?? []) as Entidad[];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-sm text-carbon-500">
          Bancos, cooperativas, financieras, procesadoras y otros aliados. Los costos, contactos y condiciones son internos: el público solo ve el
          nombre, el logo (si la entidad lo autorizó) y sus promociones publicadas.
        </p>
        <Link href="/admin/financieras/nueva" className="btn-primario">+ Nueva entidad</Link>
      </div>

      {!entidades.length ? (
        <div className="tarjeta p-6 text-sm text-carbon-500">Todavía no cargaste ninguna entidad. Empezá por las que estás negociando (por ejemplo, Cooperativa Universitaria o Bancard).</div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {entidades.map((e) => {
            const publicadas = e.promociones_bancarias.filter((p) => p.estado === 'publicada').length;
            const integ = INTEGRACION[e.integracion] ?? INTEGRACION.sin_contacto;
            return (
              <div key={e.id} className={`tarjeta flex gap-4 p-4 ${e.estado === 'suspendida' ? 'opacity-60' : ''}`}>
                <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-lavanda">
                  {e.logo_path ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={urlFoto(e.logo_path)} alt="" className="h-full w-full object-contain" />
                  ) : (
                    <span className="text-lg font-extrabold text-violeta">{e.nombre.slice(0, 2).toUpperCase()}</span>
                  )}
                </div>
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`/admin/financieras/${e.id}`} className="font-extrabold text-violeta hover:underline">{e.nombre}</Link>
                    <span className="text-[12px] text-carbon-500">{TIPOS_ENTIDAD[e.tipo]}</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <Etiqueta tono={integ.tono}>{integ.nombre}</Etiqueta>
                    {e.estado === 'suspendida' && <Etiqueta tono="error">Suspendida</Etiqueta>}
                    {publicadas > 0 && <Etiqueta tono="lima">{publicadas} promo{publicadas > 1 ? 's' : ''} publicada{publicadas > 1 ? 's' : ''}</Etiqueta>}
                    {e.logo_path && !e.logo_autorizado && <Etiqueta tono="alerta">Logo sin autorización</Etiqueta>}
                  </div>
                  <p className="text-[12px] text-carbon-500">
                    {[
                      e.tarjetas.length ? e.tarjetas.join(', ') : '',
                      e.procesadoras.length ? `vía ${e.procesadoras.join(', ')}` : '',
                      Number(e.costo_procesamiento_pct) ? `cobro ${e.costo_procesamiento_pct}%` : '',
                      Number(e.costo_financiero_pct) ? `financiero ${e.costo_financiero_pct}%` : '',
                      e.acreditacion_dias ? `acredita en ${e.acreditacion_dias} días` : '',
                      e.convenio_hasta ? `convenio hasta ${fecha(e.convenio_hasta)}` : '',
                      e.contacto_nombre ? `contacto: ${e.contacto_nombre}` : '',
                    ].filter(Boolean).join(' · ') || 'Sin datos comerciales todavía'}
                  </p>
                  <div className="flex gap-2 pt-1">
                    <Link href={`/admin/financieras/${e.id}`} className="chip">Editar</Link>
                    <Link href={`/admin/financieras/promociones/nueva?entidad=${e.id}`} className="chip">+ Promoción</Link>
                    <form action={estadoEntidad}>
                      <input type="hidden" name="id" value={e.id} />
                      <input type="hidden" name="estado" value={e.estado === 'activa' ? 'suspendida' : 'activa'} />
                      <button className="chip">{e.estado === 'activa' ? 'Suspender' : 'Reactivar'}</button>
                    </form>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
      <p className="text-[12px] text-carbon-500">Suspender una entidad pausa sus promociones publicadas. Al reactivarla, volvé a publicarlas a mano.</p>
    </div>
  );
}
