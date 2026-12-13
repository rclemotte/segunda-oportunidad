import { requerirAdmin } from '@/lib/sesion';
import { fecha } from '@/lib/format';
import { ESTADOS_ANUNCIANTE, TIPOS_FINANCIEROS, hoyPy, nombreTipo, type Anunciante } from '@/lib/ads';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { BotonAccion } from '../../Boton';
import { revisarAnunciante } from '../actions';
import { FormAutorizacion } from './FormAutorizacion';

export const dynamic = 'force-dynamic';

export default async function AnunciantesAdmin() {
  const { supabase } = await requerirAdmin();
  const [{ data }, { data: cs }, { data: ents }] = await Promise.all([
    supabase.from('ads_anunciantes').select('*').order('creado_en', { ascending: false }),
    supabase.from('ads_campanas').select('anunciante_id, estado'),
    supabase.from('entidades_financieras').select('id, nombre').order('nombre'),
  ]);
  const entidades = (ents ?? []) as { id: string; nombre: string }[];
  const hoy = hoyPy();
  const anunciantes = (data ?? []) as Anunciante[];
  const orden = { pendiente: 0, rechazado: 1, aprobado: 2, suspendido: 3 };
  anunciantes.sort((a, b) => orden[a.estado] - orden[b.estado]);
  const cuenta = (id: string) => (cs ?? []).filter((c) => c.anunciante_id === id && !['borrador', 'cancelada'].includes(c.estado as string)).length;

  return (
    <div className="space-y-3">
      <p className="text-sm text-carbon-500">
        Los vendedores y proveedores aprobados quedan aprobados solos. Comercios, marcas, bancos, cooperativas y aseguradoras se registran en <b>pasamanos.com.py/anunciar</b> y esperan tu aprobación.
      </p>
      {anunciantes.length === 0 && <p className="tarjeta p-5 text-sm text-carbon-500">Todavía no hay anunciantes.</p>}
      <div className="grid gap-3 lg:grid-cols-2">
        {anunciantes.map((a) => (
          <div key={a.id} className="tarjeta space-y-1.5 p-4 text-sm">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-bold text-violeta">#{a.numero} · {a.nombre}</p>
                <p className="text-carbon-500">{nombreTipo(a.tipo)}{a.rubro ? ` · ${a.rubro}` : ''}</p>
              </div>
              <Etiqueta tono={ESTADOS_ANUNCIANTE[a.estado].tono}>{ESTADOS_ANUNCIANTE[a.estado].nombre}</Etiqueta>
            </div>
            {(a.razon_social || a.ruc) && <p>{[a.razon_social, a.ruc && `RUC ${a.ruc}`].filter(Boolean).join(' · ')}{a.representante ? ` · ${a.representante}` : ''}</p>}
            <p>{a.telefono}{a.email ? ` · ${a.email}` : ''}</p>
            {a.sitio_web && <a href={a.sitio_web} target="_blank" rel="noreferrer" className="break-all text-[13px] font-bold text-violeta underline">{a.sitio_web}</a>}
            <p className="text-[12px] text-carbon-500">Alta el {fecha(a.creado_en)} · {cuenta(a.id)} campaña(s) enviadas</p>
            {a.motivo && <p className="text-[12px] text-error">Motivo: {a.motivo}</p>}
            {TIPOS_FINANCIEROS.includes(a.tipo) && (
              <div className="space-y-1.5 border-t border-carbon/10 pt-2">
                {a.autorizacion_verificada && (!a.autorizacion_vence || a.autorizacion_vence >= hoy) ? (
                  <Etiqueta tono="ok">Autorizado: {a.autorizacion_organismo} {a.autorizacion_numero}{a.autorizacion_vence ? ` (vence ${fecha(a.autorizacion_vence)})` : ''}</Etiqueta>
                ) : (
                  <Etiqueta tono="alerta">{a.autorizacion_verificada ? 'Autorización vencida' : 'Falta verificar la autorización financiera'}</Etiqueta>
                )}
                <FormAutorizacion a={a} entidades={entidades} />
              </div>
            )}
            <div className="flex flex-wrap gap-2 pt-1">
              {a.estado !== 'aprobado' && <BotonAccion accion={revisarAnunciante} args={[a.id, 'aprobado']} texto="Aprobar" clase="btn-acento h-9 px-4 text-[13px]" confirmar={`¿Aprobar a ${a.nombre}?`} />}
              {a.estado === 'pendiente' && <BotonAccion accion={revisarAnunciante} args={[a.id, 'rechazado']} texto="Pedir correcciones" clase="btn-secundario h-9 px-3 text-[13px]" pedirTexto="¿Qué tiene que corregir?" />}
              {a.estado === 'aprobado' && <BotonAccion accion={revisarAnunciante} args={[a.id, 'suspendido']} texto="Suspender" clase="btn-secundario h-9 px-3 text-[13px] text-error" pedirTexto="Motivo de la suspensión (sus campañas se suspenden)" />}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
