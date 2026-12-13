import Link from 'next/link';
import { CheckCircle2, CircleAlert } from 'lucide-react';
import { requerirSesion } from '@/lib/sesion';
import { gs } from '@/lib/format';
import {
  ESTADOS_ALTA, docActual,
  type Conductor, type DocLogistica, type DocRequerido, type MiConductor, type Nivel, type TipoVehiculo, type Vehiculo,
} from '@/lib/enviosPropios';
import { Aviso } from '@/components/ui/Aviso';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { Kpi } from '@/components/ui/Kpi';
import { Titulo } from '@/components/ui/Titulo';
import { AvisoPrueba } from '@/components/enviosPropios/AvisoPrueba';
import { SubirDocumento } from '@/components/enviosPropios/SubirDocumento';
import { FormConductor } from './FormConductor';
import { Vehiculos } from './Vehiculos';

export const metadata = { title: 'Conductor · Pasamanos Envíos' };

export default async function PanelConductor() {
  const { supabase, user } = await requerirSesion('/envios/conductor');
  const [{ data: c }, { data: est }, { data: tps }, { data: rq }, { data: nv }] = await Promise.all([
    supabase.from('conductores').select('*').eq('perfil_id', user.id).maybeSingle(),
    supabase.rpc('pe_mi_conductor'),
    supabase.from('tipos_vehiculo').select('*').eq('activo', true).order('orden'),
    supabase.from('docs_requeridos').select('*').in('dueno', ['conductor', 'vehiculo']).order('orden'),
    supabase.from('niveles_conductor').select('*').order('orden'),
  ]);
  const conductor = c as Conductor | null;
  const estado = est as MiConductor | null;
  const tipos = (tps ?? []) as TipoVehiculo[];
  const reqs = (rq ?? []) as DocRequerido[];
  const niveles = (nv ?? []) as Nivel[];

  let vehiculos: Vehiculo[] = [];
  let docs: DocLogistica[] = [];
  if (conductor) {
    const [v, d] = await Promise.all([
      supabase.from('vehiculos').select('*').eq('conductor_id', conductor.id).order('creado_en'),
      supabase.from('docs_logistica').select('*').eq('conductor_id', conductor.id),
    ]);
    vehiculos = (v.data ?? []) as Vehiculo[];
    docs = (d.data ?? []) as DocLogistica[];
  }
  const nivel = niveles.find((n) => n.codigo === conductor?.nivel);

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <Titulo titulo={conductor ? `Hola, ${conductor.nombre}` : 'Sumate como conductor'} subtitulo="Pasamanos Envíos · con tu propio vehículo, elegís tus rutas" volver="/envios" />
        {conductor && <Etiqueta tono={ESTADOS_ALTA[conductor.estado].tono}>{ESTADOS_ALTA[conductor.estado].nombre}</Etiqueta>}
      </div>
      <div className="mb-4 space-y-3">
        <AvisoPrueba />
        {conductor?.estado === 'rechazado' && <Aviso tipo="error">Necesitamos que corrijas algo: {conductor.motivo}</Aviso>}
        {conductor?.estado === 'suspendido' && (
          <Aviso tipo="error">
            {conductor.suspension_auto
              ? `No podés tomar rutas por ahora. ${conductor.motivo ?? ''}. Subí el documento y te reactivamos apenas lo aprobemos.`
              : `Tu cuenta está suspendida${conductor.motivo ? `: ${conductor.motivo}` : ''}. Escribinos para resolverlo.`}
          </Aviso>
        )}
      </div>

      {conductor && estado && (
        <section className="tarjeta mb-4 space-y-3 p-5">
          {estado.habilitado ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="flex items-center gap-2 font-bold text-ok"><CheckCircle2 className="h-5 w-5" /> Estás habilitado para tomar rutas.</p>
              <div className="flex gap-2">
                <Link href="/envios/conductor/cobros" className="btn-secundario h-10 px-4 text-sm">Mis cobros</Link>
                <Link href="/envios/conductor/rutas" className="btn-primario h-10 px-4 text-sm">Ver rutas</Link>
              </div>
            </div>
          ) : (
            <>
              <p className="flex items-center gap-2 font-bold text-violeta"><CircleAlert className="h-5 w-5" /> Para empezar a tomar rutas falta:</p>
              <ul className="list-disc space-y-1 pl-6 text-sm">
                {estado.faltantes.map((f) => <li key={f}>{f}</li>)}
                {conductor.estado === 'pendiente' && <li>Que revisemos tu perfil (lo hacemos cuando subas todo)</li>}
              </ul>
            </>
          )}
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
            <Kpi titulo="Nivel" valor={nivel?.nombre ?? conductor.nivel} />
            <Kpi titulo="Valor máximo por paquete" valor={gs(estado.tope_paquete_gs)} />
            <Kpi titulo="Valor máximo por ruta" valor={gs(estado.tope_ruta_gs)} />
          </div>
        </section>
      )}

      <div className="space-y-4">
        {!conductor && <FormConductor inicial={null} emailCuenta={user.email ?? ''} />}
        {conductor && !(conductor.estado === 'suspendido' && !conductor.suspension_auto) && (
          <>
            <section className="tarjeta space-y-3 p-5">
              <h2 className="text-lg font-extrabold text-violeta">Tus documentos</h2>
              <p className="text-[13px] text-carbon-500">Se guardan en un archivo privado. Solo el equipo de Pasamanos los ve.</p>
              {reqs.filter((r) => r.dueno === 'conductor').map((r) => (
                <SubirDocumento key={r.tipo} req={r} actual={docActual(docs, r.tipo)} usuarioId={user.id} duenoId={conductor.id} />
              ))}
            </section>
            <Vehiculos vehiculos={vehiculos} tipos={tipos} reqs={reqs.filter((r) => r.dueno === 'vehiculo')} docs={docs} usuarioId={user.id} />
          </>
        )}
        {conductor && (
          <details className="tarjeta p-5" open={conductor.estado === 'rechazado'}>
            <summary className="cursor-pointer text-lg font-extrabold text-violeta">Tus datos y cuenta para cobrar</summary>
            <div className="mt-3"><FormConductor inicial={conductor} emailCuenta={user.email ?? ''} /></div>
          </details>
        )}
      </div>
    </>
  );
}
