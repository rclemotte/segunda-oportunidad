import { requerirTransportadora } from '@/lib/sesion';
import { coordsDeLink, nombreEstadoEnvio } from '@/lib/envios';
import { MapaPuntos, type Punto } from '@/components/envios/Mapa';
import { cargarEnvios } from '../datos';

export const dynamic = 'force-dynamic';

const PARA_RETIRAR = ['solicitud_recibida', 'retiro_programado', 'retiro_iniciado'];
const PARA_ENTREGAR = ['en_agencia_destino', 'en_reparto', 'entrega_fallida', 'retrasado', 'en_transito', 'en_agencia', 'retirado'];

export default async function MapaOperativo() {
  const { supabase } = await requerirTransportadora();
  const [{ envios }, { data: sucursales }] = await Promise.all([
    cargarEnvios(supabase, {}),
    supabase.from('sucursales_envio').select('id, nombre, ciudad, lat, lng').eq('activo', true),
  ]);
  const puntos: Punto[] = [];
  let sinPunto = 0;
  for (const e of envios) {
    if (PARA_RETIRAR.includes(e.estado)) {
      const r = e.remitente;
      const c = r.lat != null && r.lng != null ? { lat: Number(r.lat), lng: Number(r.lng) } : coordsDeLink(r.mapa);
      if (c) puntos.push({ id: e.id, ...c, letra: 'R', color: '#6B01C5', titulo: `Retirar ${e.codigo}`, texto: `${[r.direccion, r.numero].filter(Boolean).join(' ')} · ${r.ciudad ?? ''} · ${r.horarios ?? ''}`, href: `/transportadora?q=${e.codigo}` });
      else sinPunto++;
    } else if (e.modalidad === 'domicilio' && PARA_ENTREGAR.includes(e.estado)) {
      const c = coordsDeLink(e.destinatario.mapa);
      if (c) puntos.push({ id: e.id, ...c, letra: 'E', color: '#3f8f00', titulo: `Entregar ${e.codigo}`, texto: `${nombreEstadoEnvio(e.estado)} · ${e.destinatario.direccion ?? ''} · ${e.destinatario.ciudad ?? ''}`, href: `/transportadora?q=${e.codigo}` });
      else sinPunto++;
    }
  }
  const disponibles = new Map<string, number>();
  for (const e of envios) if (e.estado === 'disponible_retiro' && e.destinatario.sucursal_id) disponibles.set(e.destinatario.sucursal_id, (disponibles.get(e.destinatario.sucursal_id) ?? 0) + 1);
  let sucSinPunto = 0;
  for (const s of sucursales ?? []) {
    if (s.lat == null || s.lng == null) { sucSinPunto++; continue; }
    const n = disponibles.get(s.id) ?? 0;
    puntos.push({ id: `s-${s.id}`, lat: Number(s.lat), lng: Number(s.lng), letra: n ? String(n) : 'S', color: n ? '#b45309' : '#9ca3af', titulo: `Sucursal ${s.nombre}`, texto: n ? `${n} paquete(s) esperando que los retiren` : s.ciudad });
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-3 text-[12px] text-carbon-500">
        <span><b className="text-violeta">R</b> retiros pendientes</span>
        <span><b style={{ color: '#3f8f00' }}>E</b> entregas a domicilio</span>
        <span><b style={{ color: '#b45309' }}>número</b> paquetes para retirar en sucursal</span>
        {(sinPunto > 0 || sucSinPunto > 0) && (
          <span className="text-alerta">
            Sin ubicación en el mapa: {sinPunto} envío(s){sucSinPunto ? ` y ${sucSinPunto} sucursal(es) (se ubican en Admin → Envíos → Sucursales)` : ''}.
          </span>
        )}
      </div>
      <MapaPuntos puntos={puntos} />
    </div>
  );
}
