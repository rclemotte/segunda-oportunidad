import { notFound } from 'next/navigation';
import { MessageCircle, PackageCheck, Truck } from 'lucide-react';
import { crearClienteServidor } from '@/lib/supabase/server';
import { fecha, fechaHora } from '@/lib/format';
import { linkWhatsapp } from '@/lib/whatsapp';
import { ESTADOS_ENVIO_PE, type EstadoEnvioPe } from '@/lib/enviosPropios';
import { Aviso } from '@/components/ui/Aviso';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { MapaPuntos } from '@/components/envios/Mapa';
import { ConfirmarUbicacion } from './Confirmar';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Seguimiento de tu envío · Pasamanos Envíos', robots: { index: false } };

type Seg = {
  codigo: string; comercio: string; comercio_telefono: string; pedido: string; estado: EstadoEnvioPe; estado_nombre: string; prueba: boolean;
  nombre: string; direccion: string; ciudad: string; referencia: string; lat: number | null; lng: number | null;
  ubicacion_confirmada: boolean; disponibilidad: string; retiro_fecha: string; entrega_desde: string | null; entrega_hasta: string | null;
  puede_ubicar: boolean; puede_mover_pin: boolean; codigo_recepcion: string | null;
  en_camino: { conductor: string | null; vehiculo: string | null; antes: number; lat: number | null; lng: number | null; cuando: string | null } | null;
  eventos: { nota: string; estado: string; cuando: string }[];
};

export default async function Seguimiento({ params }: { params: { token: string } }) {
  if (!/^[0-9a-f]{20,64}$/.test(params.token)) notFound();
  const supabase = crearClienteServidor();
  const { data } = await supabase.rpc('pe_seguimiento', { p_token: params.token });
  const s = data as Seg | null;
  if (!s) notFound();
  const wa = linkWhatsapp(s.comercio_telefono, `Hola, consulto por mi envío ${s.codigo}${s.pedido ? ` (pedido ${s.pedido})` : ''}.`);

  return (
    <div className="contenedor max-w-2xl space-y-4 pt-4 md:pt-8">
      <div>
        <p className="text-sm text-carbon-500">Pasamanos Envíos · {s.codigo}</p>
        <h1 className="text-2xl font-extrabold text-violeta">Hola, {s.nombre}</h1>
        <p className="text-sm">Tu envío de <b>{s.comercio}</b>{s.pedido ? ` (pedido ${s.pedido})` : ''}</p>
      </div>
      {s.prueba && <Aviso tipo="alerta">Este es un envío de prueba de Pasamanos Envíos.</Aviso>}
      <section className="tarjeta space-y-2 p-5">
        <div className="flex items-center justify-between gap-2">
          <p className="text-lg font-extrabold text-violeta">{s.estado_nombre}</p>
          <Etiqueta tono={ESTADOS_ENVIO_PE[s.estado]?.tono ?? 'gris'}>{ESTADOS_ENVIO_PE[s.estado]?.nombre ?? s.estado}</Etiqueta>
        </div>
        <p className="text-sm text-carbon-500">
          La tienda lo despacha el {fecha(s.retiro_fecha)}
          {s.entrega_desde ? `. Entrega estimada de ${s.entrega_desde.slice(0, 5)} a ${(s.entrega_hasta ?? '').slice(0, 5)}` : ''}.
        </p>
        {s.en_camino && (
          <div className="space-y-2 rounded-2xl bg-ok-bg p-4 text-sm">
            <p className="flex items-center gap-2 font-bold text-ok"><Truck className="h-5 w-5" /> {s.en_camino.conductor ?? 'El conductor'} está en camino{s.en_camino.vehiculo ? ` (${s.en_camino.vehiculo.toLowerCase()})` : ''}</p>
            <p className="text-carbon-500">
              {s.en_camino.antes === 0 ? 'Sos la próxima entrega.' : `Hay ${s.en_camino.antes} ${s.en_camino.antes === 1 ? 'entrega' : 'entregas'} antes de la tuya.`}
              {s.en_camino.cuando ? ` Ubicación actualizada ${fechaHora(s.en_camino.cuando)}.` : ''}
            </p>
            {s.en_camino.lat != null && s.en_camino.lng != null && (
              <MapaPuntos alto={220} puntos={[
                { id: 'c', lat: Number(s.en_camino.lat), lng: Number(s.en_camino.lng), titulo: 'Conductor', letra: 'C', color: '#470A7F' },
                ...(s.lat != null && s.lng != null ? [{ id: 'd', lat: Number(s.lat), lng: Number(s.lng), titulo: 'Tu ubicación', letra: 'V', color: '#6B01C5' }] : []),
              ]} />
            )}
          </div>
        )}
        {s.codigo_recepcion && (
          <div className="mt-2 flex items-center gap-3 rounded-2xl bg-lavanda p-4">
            <PackageCheck className="h-8 w-8 shrink-0 text-violeta" />
            <div>
              <p className="text-[13px] text-violeta">Tu código de recepción</p>
              <p className="font-mono text-3xl font-extrabold tracking-[0.3em] text-violeta">{s.codigo_recepcion}</p>
              <p className="text-[12px] text-carbon-500">Dáselo al conductor solo cuando tengas el paquete en la mano.</p>
            </div>
          </div>
        )}
      </section>
      {s.puede_ubicar && (
        <ConfirmarUbicacion token={params.token} lat={s.lat} lng={s.lng} referencia={s.referencia} disponibilidad={s.disponibilidad}
          moverPin={s.puede_mover_pin} confirmada={s.ubicacion_confirmada} />
      )}
      <section className="tarjeta space-y-2 p-5 text-sm">
        <h2 className="font-extrabold text-violeta">Novedades</h2>
        <ol className="space-y-2 border-l-2 border-lavanda pl-4">
          {s.eventos.map((e, i) => (
            <li key={i}><p className="font-semibold">{e.nota}</p><p className="text-[12px] text-carbon-500">{fechaHora(e.cuando)}</p></li>
          ))}
        </ol>
      </section>
      {wa && (
        <a href={wa} target="_blank" rel="noreferrer" className="btn-secundario h-11 w-full"><MessageCircle className="h-4 w-4" /> Escribirle a {s.comercio}</a>
      )}
      <p className="pb-6 text-center text-[12px] text-carbon-500">Si algo no está bien con tu envío, avisale a la tienda. No compartas tu código de recepción antes de recibir el paquete.</p>
    </div>
  );
}
