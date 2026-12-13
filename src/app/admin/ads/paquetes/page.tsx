import { requerirAdmin } from '@/lib/sesion';
import { fecha, fechaHora, gs } from '@/lib/format';
import { ESTADOS_SOLICITUD, nombreTipo, type Anunciante, type Paquete, type SolicitudPaquete } from '@/lib/ads';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { BotonAccion } from '../../Boton';
import { gestionarSolicitud } from '../actions';
import { FormPaquete } from './FormPaquete';

export const dynamic = 'force-dynamic';

const PARA = { todos: 'Todos', externos: 'Marcas y empresas', financieros: 'Financieros' };

export default async function PaquetesAds() {
  const { supabase } = await requerirAdmin();
  const [{ data: ps }, { data: ss }] = await Promise.all([
    supabase.from('ads_paquetes').select('*').order('orden'),
    supabase.from('ads_paquete_solicitudes').select('*').order('creado_en', { ascending: false }).limit(200),
  ]);
  const paquetes = (ps ?? []) as Paquete[];
  const solicitudes = (ss ?? []) as SolicitudPaquete[];
  const { data: an } = solicitudes.length
    ? await supabase.from('ads_anunciantes').select('*').in('id', Array.from(new Set(solicitudes.map((s) => s.anunciante_id))))
    : { data: [] };
  const anunciantes = new Map(((an ?? []) as Anunciante[]).map((a) => [a.id, a]));
  const nombrePaq = new Map(paquetes.map((p) => [p.id, p.nombre]));
  const abiertas = solicitudes.filter((s) => ['pendiente', 'en_conversacion'].includes(s.estado));
  const cerradas = solicitudes.filter((s) => !['pendiente', 'en_conversacion'].includes(s.estado));

  const Solicitud = ({ s }: { s: SolicitudPaquete }) => {
    const a = anunciantes.get(s.anunciante_id);
    return (
      <div className="tarjeta space-y-1.5 p-4 text-sm">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="font-bold text-violeta">#{s.numero} · {s.paquete_id ? nombrePaq.get(s.paquete_id) : 'Paquete borrado'}</p>
            <p className="text-carbon-500">{a ? `${a.nombre} · ${nombreTipo(a.tipo)}` : ''}</p>
          </div>
          <Etiqueta tono={ESTADOS_SOLICITUD[s.estado].tono}>{ESTADOS_SOLICITUD[s.estado].nombre}</Etiqueta>
        </div>
        {a && <p>{a.telefono}{a.email ? ` · ${a.email}` : ''}</p>}
        <p className="text-[13px]">
          {s.desde ? `Desde el ${fecha(s.desde)}` : 'Sin fecha'}{s.presupuesto_gs ? ` · Presupuesto ${gs(s.presupuesto_gs)}` : ''}
        </p>
        {s.mensaje && <p className="rounded-2xl bg-lila/40 p-2 text-[13px]">“{s.mensaje}”</p>}
        {s.nota_admin && <p className="text-[12px] text-carbon-500">Nota: {s.nota_admin}</p>}
        <p className="text-[12px] text-carbon-500">Recibida {fechaHora(s.creado_en)}</p>
        {['pendiente', 'en_conversacion'].includes(s.estado) && (
          <div className="flex flex-wrap gap-2 pt-1">
            {s.estado === 'pendiente' && <BotonAccion accion={gestionarSolicitud} args={[s.id, 'en_conversacion']} texto="Lo contacto" clase="btn-secundario h-9 px-3 text-[13px]" pedirTexto="Nota interna (opcional)" />}
            <BotonAccion accion={gestionarSolicitud} args={[s.id, 'cerrada']} texto="Acordado" clase="btn-acento h-9 px-4 text-[13px]" pedirTexto="¿Qué se acordó? (precio, fechas)" />
            <BotonAccion accion={gestionarSolicitud} args={[s.id, 'descartada']} texto="Descartar" clase="btn-secundario h-9 px-3 text-[13px] text-error" pedirTexto="Motivo (lo ve el anunciante)" />
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <h2 className="text-lg font-extrabold text-tinta">Solicitudes abiertas ({abiertas.length})</h2>
        {abiertas.length === 0 && <p className="tarjeta p-5 text-sm text-carbon-500">No hay solicitudes abiertas.</p>}
        <div className="grid gap-3 lg:grid-cols-2">{abiertas.map((s) => <Solicitud key={s.id} s={s} />)}</div>
      </section>
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-extrabold text-tinta">Paquetes corporativos</h2>
          <FormPaquete />
        </div>
        <p className="text-[13px] text-carbon-500">
          Los ven los anunciantes aprobados en /anunciar y piden una propuesta. Los precios son “desde”: el acuerdo final se carga como campañas normales y se paga por transferencia antes de empezar.
        </p>
        <div className="grid gap-3 lg:grid-cols-3">
          {paquetes.map((p) => (
            <div key={p.id} className={`tarjeta space-y-1.5 p-4 text-sm ${p.activo ? '' : 'opacity-60'}`}>
              <div className="flex items-start justify-between gap-2">
                <p className="font-bold text-violeta">{p.nombre}</p>
                <Etiqueta tono={p.activo ? 'violeta' : 'gris'}>{p.activo ? PARA[p.para] : 'Oculto'}</Etiqueta>
              </div>
              <p className="text-carbon-500">{p.descripcion}</p>
              <ul className="list-disc pl-5 text-[13px]">{p.incluye.map((i) => <li key={i}>{i}</li>)}</ul>
              <p className="font-bold">Desde {gs(p.precio_desde_gs)} · {p.dias} días</p>
              <FormPaquete p={p} />
            </div>
          ))}
        </div>
      </section>
      {cerradas.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-lg font-extrabold text-tinta">Historial</h2>
          <div className="grid gap-3 lg:grid-cols-2">{cerradas.map((s) => <Solicitud key={s.id} s={s} />)}</div>
        </section>
      )}
    </div>
  );
}
