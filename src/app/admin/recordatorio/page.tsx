import Link from 'next/link';
import { requerirAdmin } from '@/lib/sesion';
import { Aviso } from '@/components/ui/Aviso';
import { Kpi } from '@/components/ui/Kpi';
import { fechaHora } from '@/lib/format';
import {
  SEGMENTOS,
  textosSegmento,
  htmlRecordatorio,
  textoWhatsapp,
  type Destinatario,
  type Segmento,
} from '@/lib/recordatorio';
import { linkWhatsapp } from '@/lib/whatsapp';
import { FormRecordatorio } from './FormRecordatorio';

export const dynamic = 'force-dynamic';

type Envio = { id: string; segmento: string; asunto: string; destinatarios: number; emails_enviados: number; creado_en: string };

/** Admin → Vendedores → Recordatorio (0080): "gracias por confiar, seguí publicando y renovando" */
export default async function RecordatorioAdmin({ searchParams }: { searchParams: { seg?: string } }) {
  const { supabase } = await requerirAdmin();
  const seg = (searchParams.seg && searchParams.seg in SEGMENTOS ? searchParams.seg : 'todos') as Segmento;
  const [{ data, error }, { data: envios }] = await Promise.all([
    supabase.rpc('admin_recordatorio_destinatarios', { p_segmento: seg }),
    supabase.from('recordatorios_vendedores').select('id, segmento, asunto, destinatarios, emails_enviados, creado_en').order('creado_en', { ascending: false }).limit(10),
  ]);
  if (error) return <Aviso tipo="alerta">Falta correr la migración 0080 (y la 0089 para el grupo sin ubicación) en Supabase. ({error.message})</Aviso>;

  const lista = (data ?? []) as Destinatario[];
  const conEmail = lista.filter((d) => d.email).length;
  const vencidas = lista.reduce((s, d) => s + Number(d.vencidas) + Number(d.por_vencer), 0);
  const ultimo = ((envios ?? []) as Envio[])[0];
  const diasDesdeUltimo = ultimo ? Math.floor((Date.now() - new Date(ultimo.creado_en).getTime()) / 86400000) : null;
  const textos = textosSegmento(seg);
  const sinUbicacion = lista.filter((d) => d.sin_ubicacion).length;
  const ejemplo: Destinatario = lista[0] ?? {
    id: '', alias: 'Tu tienda', nombre: 'María', email: null, telefono: null, activas: 0, vencidas: 2, por_vencer: 1, vendidas: 0, ultima_publicacion: null,
  };

  return (
    <div className="space-y-6">
      <p className="text-sm text-carbon-500">
        Un mensaje de agradecimiento que invita a seguir publicando y a renovar lo que sigue disponible. Le llega por email y en la campanita de la app, con un párrafo
        distinto según cómo está su tienda (vencidas, por vencer, sin prendas a la vista). El grupo &quot;Sin ubicación de retiro&quot; trae su propio mensaje: les pide
        marcar en el mapa dónde retiramos sus ventas.
      </p>

      <nav className="flex flex-wrap gap-2">
        {(Object.keys(SEGMENTOS) as Segmento[]).map((k) => (
          <Link key={k} href={k === 'todos' ? '/admin/recordatorio' : `/admin/recordatorio?seg=${k}`} className={`chip ${k === seg ? 'chip-activo' : ''}`}>
            {SEGMENTOS[k].nombre}
          </Link>
        ))}
      </nav>

      <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi titulo="Vendedores en el grupo" valor={String(lista.length)} nota={SEGMENTOS[seg].nota} />
        <Kpi titulo="Con email" valor={String(conEmail)} nota="A los demás solo les llega a la campanita" />
        {seg === 'sin_ubicacion' ? (
          <Kpi titulo="Sin ubicación de retiro" valor={String(sinUbicacion)} nota="Se va achicando a medida que la marcan" />
        ) : (
          <Kpi titulo="Publicaciones para renovar" valor={String(vencidas)} nota="Vencidas o que vencen en 2 días" />
        )}
        <Kpi titulo="Último envío" valor={ultimo ? fechaHora(ultimo.creado_en) : 'Nunca'} nota={ultimo ? `${ultimo.destinatarios} vendedores` : undefined} />
      </section>

      {diasDesdeUltimo !== null && diasDesdeUltimo < 7 && (
        <Aviso tipo="alerta">
          El último recordatorio salió hace {diasDesdeUltimo === 0 ? 'menos de un día' : diasDesdeUltimo === 1 ? '1 día' : `${diasDesdeUltimo} días`}. Mandarlo muy seguido puede
          cansar a los vendedores: lo ideal es una vez cada 2 a 4 semanas.
        </Aviso>
      )}

      <FormRecordatorio
        key={seg}
        segmento={seg}
        cantidad={lista.length}
        asuntoInicial={textos.asunto}
        mensajeInicial={textos.mensaje}
        vistaPrevia={htmlRecordatorio(ejemplo, textos.mensaje, seg)}
        ejemplo={ejemplo}
      />

      <section className="tarjeta space-y-3 p-5">
        <h2 className="text-lg font-extrabold text-tinta">Quiénes lo reciben ({lista.length})</h2>
        <p className="text-[12px] text-carbon-500">El botón de WhatsApp abre el chat con un mensaje listo, por si querés escribirle a alguien en persona.</p>
        {lista.length === 0 ? (
          <p className="text-sm text-carbon-500">No hay vendedores en este grupo.</p>
        ) : (
          <ul className="divide-y divide-violeta-100">
            {lista.map((d) => {
              const wa = linkWhatsapp(d.telefono, textoWhatsapp(d, seg));
              return (
                <li key={d.id} className="flex flex-wrap items-center gap-2 py-2.5 text-sm">
                  <div className="min-w-0 flex-1">
                    <p className="font-bold">{d.alias}</p>
                    <p className="text-[12px] text-carbon-500">
                      {d.nombre || 'Sin nombre'} · {d.email || 'sin email'} · {d.activas} a la vista
                      {Number(d.vencidas) > 0 && ` · ${d.vencidas} vencidas`}
                      {Number(d.por_vencer) > 0 && ` · ${d.por_vencer} por vencer`}
                      {d.sin_ubicacion && ' · sin ubicación de retiro'}
                    </p>
                  </div>
                  {wa && (
                    <a href={wa} target="_blank" rel="noreferrer" className="chip">
                      WhatsApp
                    </a>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {(envios ?? []).length > 0 && (
        <section className="tarjeta space-y-3 p-5">
          <h2 className="text-lg font-extrabold text-tinta">Envíos anteriores</h2>
          <ul className="divide-y divide-violeta-100 text-sm">
            {((envios ?? []) as Envio[]).map((e) => (
              <li key={e.id} className="py-2">
                <b>{fechaHora(e.creado_en)}</b> · {SEGMENTOS[e.segmento as Segmento]?.nombre ?? e.segmento} · {e.destinatarios} vendedores · {e.emails_enviados} emails
                <span className="block text-[12px] text-carbon-500">{e.asunto}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
