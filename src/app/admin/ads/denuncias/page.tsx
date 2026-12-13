import Link from 'next/link';
import { requerirAdmin } from '@/lib/sesion';
import { fechaHora } from '@/lib/format';
import { MOTIVOS_DENUNCIA, type Campana } from '@/lib/ads';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { TarjetaCampana } from '../TarjetaCampana';
import { completarCampanas } from '../datos';
import { BotonAccion } from '../../Boton';
import { aceptarDenuncias, descartarDenuncias } from '../actions';

export const dynamic = 'force-dynamic';

type Denuncia = { id: string; numero: number; campana_id: string; motivo: string; detalle: string; perfil_id: string | null; estado: string; resolucion: string | null; creado_en: string; resuelto_en: string | null };

const motivo = (m: string) => MOTIVOS_DENUNCIA.find((x) => x.id === m)?.nombre ?? m;

export default async function DenunciasAds({ searchParams }: { searchParams: { f?: string } }) {
  const { supabase } = await requerirAdmin();
  const resueltas = searchParams.f === 'resueltas';
  const { data } = await supabase
    .from('ads_denuncias')
    .select('*')
    .eq('estado', 'pendiente')
    .order('creado_en', { ascending: false })
    .limit(300);
  const { data: viejas } = resueltas
    ? await supabase.from('ads_denuncias').select('*').neq('estado', 'pendiente').order('resuelto_en', { ascending: false }).limit(100)
    : { data: [] };
  const lista = ((resueltas ? viejas : data) ?? []) as Denuncia[];
  const campanaIds = Array.from(new Set(lista.map((d) => d.campana_id)));
  const { data: cs } = campanaIds.length ? await supabase.from('ads_campanas').select('*').in('id', campanaIds) : { data: [] };
  const campanas = (cs ?? []) as Campana[];
  const x = await completarCampanas(supabase, campanas);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <Link href="/admin/ads/denuncias" className={`chip ${!resueltas ? 'chip-activo' : ''}`}>Pendientes ({(data ?? []).length})</Link>
        <Link href="/admin/ads/denuncias?f=resueltas" className={`chip ${resueltas ? 'chip-activo' : ''}`}>Resueltas</Link>
      </div>
      <p className="text-[13px] text-carbon-500">
        Las personas denuncian desde “Sobre este anuncio”. Con 3 denuncias de personas distintas la campaña se pausa sola hasta que la revises.
        Aceptar suspende la campaña por culpa del anunciante (sin reembolso). Descartar la devuelve a como estaba y le avisa al anunciante.
      </p>
      {campanas.length === 0 && <p className="tarjeta p-5 text-sm text-carbon-500">{resueltas ? 'Todavía no hay denuncias resueltas.' : 'No hay denuncias pendientes.'}</p>}
      <div className="space-y-4">
        {campanas.map((c) => {
          const ds = lista.filter((d) => d.campana_id === c.id);
          return (
            <section key={c.id} className="grid gap-3 lg:grid-cols-2">
              <TarjetaCampana c={c} anunciante={x.anunciantes.get(c.anunciante_id)} espacio={x.espacios.get(c.espacio)} piezas={x.piezasDe(c.id)} prendas={x.prendasDe(c.id)} />
              <div className="tarjeta space-y-3 p-4 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <b className="text-tinta">{ds.length} denuncia(s)</b>
                  {c.revision_denuncias && <Etiqueta tono="error">Pausada por denuncias</Etiqueta>}
                </div>
                <ul className="space-y-2">
                  {ds.map((d) => (
                    <li key={d.id} className="rounded-2xl bg-lila/40 p-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <b>{motivo(d.motivo)}</b>
                        <span className="text-[12px] text-carbon-500">#{d.numero} · {fechaHora(d.creado_en)} · {d.perfil_id ? 'con cuenta' : 'sin cuenta'}</span>
                        {d.estado !== 'pendiente' && <Etiqueta tono={d.estado === 'aceptada' ? 'error' : 'gris'}>{d.estado === 'aceptada' ? 'Aceptada' : 'Descartada'}</Etiqueta>}
                      </div>
                      {d.detalle && <p className="mt-1 text-carbon">“{d.detalle}”</p>}
                      {d.resolucion && <p className="mt-1 text-[12px] text-carbon-500">Resolución: {d.resolucion}</p>}
                    </li>
                  ))}
                </ul>
                {!resueltas && (
                  <div className="flex flex-wrap gap-2">
                    <BotonAccion accion={descartarDenuncias} args={[c.id]} texto="Descartar, el anuncio está bien" clase="btn-secundario h-10 px-4 text-sm" pedirTexto="Nota para el anunciante (opcional)" />
                    <BotonAccion accion={aceptarDenuncias} args={[c.id]} texto="Aceptar y suspender" clase="h-10 rounded-full bg-error px-4 text-sm font-bold text-white" pedirTexto="Motivo de la suspensión (lo ve el anunciante)" />
                  </div>
                )}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
