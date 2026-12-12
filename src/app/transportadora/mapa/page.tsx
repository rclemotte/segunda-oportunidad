import Link from 'next/link';
import { Navigation } from 'lucide-react';
import { requerirTransportadora } from '@/lib/sesion';
import { coordsDeLink, nombreEstadoEnvio } from '@/lib/envios';
import { MapaPuntos, type Punto } from '@/components/envios/Mapa';
import { cargarEnvios } from '../datos';

export const dynamic = 'force-dynamic';

const PARA_RETIRAR = ['solicitud_recibida', 'retiro_programado', 'retiro_iniciado'];
const PARA_ENTREGAR = ['en_agencia_destino', 'en_reparto', 'entrega_fallida', 'retrasado', 'en_transito', 'en_agencia', 'retirado'];

const VER = [
  { id: 'todo', nombre: 'Todo' },
  { id: 'retiros', nombre: 'Retiros' },
  { id: 'entregas', nombre: 'Entregas' },
  { id: 'sucursales', nombre: 'Sucursales' },
] as const;

function km(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const r = (x: number) => (x * Math.PI) / 180;
  const h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/** Orden de visita por cercanía (vecino más cercano), arrancando por el primer punto. */
function ordenarRuta(ps: Punto[]) {
  if (ps.length < 3) return ps;
  const resto = ps.slice(1);
  const ruta = [ps[0]];
  while (resto.length) {
    const ult = ruta[ruta.length - 1];
    let mejor = 0;
    for (let i = 1; i < resto.length; i++) if (km(ult, resto[i]) < km(ult, resto[mejor])) mejor = i;
    ruta.push(resto.splice(mejor, 1)[0]);
  }
  return ruta;
}

export default async function MapaOperativo({ searchParams }: { searchParams: { ver?: string } }) {
  const ver = VER.find((v) => v.id === searchParams.ver)?.id ?? 'todo';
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

  const visibles = puntos.filter((p) =>
    ver === 'todo' ? true : ver === 'retiros' ? p.letra === 'R' : ver === 'entregas' ? p.letra === 'E' : p.id.startsWith('s-'),
  );
  // Ruta sugerida para el día: retiros y entregas ordenados por cercanía (Google Maps admite hasta 10 paradas)
  const ruta = ordenarRuta(visibles.filter((p) => p.letra === 'R' || p.letra === 'E'));
  const tramo = ruta.slice(0, 10);
  const linkRuta = tramo.length >= 2
    ? `https://www.google.com/maps/dir/${tramo.map((p) => `${p.lat.toFixed(6)},${p.lng.toFixed(6)}`).join('/')}`
    : null;

  return (
    <div className="space-y-3">
      <nav className="flex flex-wrap gap-2">
        {VER.map((v) => (
          <Link key={v.id} href={`/transportadora/mapa${v.id === 'todo' ? '' : `?ver=${v.id}`}`} className={`chip ${ver === v.id ? 'chip-activo' : ''}`}>
            {v.nombre}
          </Link>
        ))}
      </nav>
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
      <MapaPuntos puntos={visibles} />
      {ruta.length > 0 && (
        <section className="tarjeta p-4 text-sm">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <h2 className="mr-auto font-extrabold text-violeta">Ruta sugerida ({ruta.length} paradas)</h2>
            {linkRuta && (
              <a href={linkRuta} target="_blank" rel="noreferrer" className="btn-primario h-10 px-4 text-sm">
                <Navigation className="h-4 w-4" /> Abrir en Google Maps{ruta.length > 10 ? ' (primeras 10)' : ''}
              </a>
            )}
          </div>
          <ol className="space-y-1.5">
            {ruta.map((p, i) => (
              <li key={p.id} className="flex gap-2">
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-[11px] font-bold text-white" style={{ background: p.color }}>{i + 1}</span>
                <span>
                  {p.href ? <Link href={p.href} className="font-bold text-violeta">{p.titulo}</Link> : <b>{p.titulo}</b>}
                  {p.texto && <span className="text-carbon-500"> · {p.texto}</span>}
                </span>
              </li>
            ))}
          </ol>
          <p className="mt-2 text-[12px] text-carbon-500">Orden por cercanía, empezando por el primer retiro. Ajustalo según el tránsito y los horarios de cada uno.</p>
        </section>
      )}
    </div>
  );
}
