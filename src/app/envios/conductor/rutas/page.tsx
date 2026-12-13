import Link from 'next/link';
import { Clock, MapPin, Navigation, Package, Route } from 'lucide-react';
import { requerirSesion } from '@/lib/sesion';
import { fecha as fmtFecha, gs } from '@/lib/format';
import { linkNavegar } from '@/lib/rutas';
import { ESTADOS_RUTA_PE, duracion, hora, type MiConductor, type MiRuta, type RutaDisponible } from '@/lib/enviosPropios';
import { Aviso } from '@/components/ui/Aviso';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { Titulo } from '@/components/ui/Titulo';
import { AvisoPrueba } from '@/components/enviosPropios/AvisoPrueba';
import { BotonAccion } from '@/app/admin/Boton';
import { Aceptar } from './Aceptar';
import { soltarRuta } from './actions';

export const metadata = { title: 'Rutas · Pasamanos Envíos' };
export const dynamic = 'force-dynamic';

export default async function RutasConductor() {
  const { supabase } = await requerirSesion('/envios/conductor/rutas');
  const { data: est } = await supabase.rpc('pe_mi_conductor');
  const yo = est as MiConductor | null;
  if (!yo) {
    return (
      <>
        <Titulo titulo="Rutas" volver="/envios/conductor" />
        <Aviso tipo="info">Primero <Link href="/envios/conductor" className="font-bold underline">registrate como conductor</Link>.</Aviso>
      </>
    );
  }
  const [{ data: d, error }, { data: m }] = await Promise.all([supabase.rpc('pe_rutas_disponibles'), supabase.rpc('pe_mis_rutas')]);
  const disponibles = (d ?? []) as RutaDisponible[];
  const mias = ((m ?? []) as MiRuta[]).filter((r) => r.estado !== 'finalizada');

  return (
    <>
      <Titulo titulo="Rutas" subtitulo="El primero que acepta se queda con la ruta" volver="/envios/conductor" />
      <div className="mb-4 space-y-3">
        <AvisoPrueba />
        {error && <Aviso tipo="error">No pudimos cargar las rutas ({error.message}).</Aviso>}
        {!yo.habilitado && <Aviso tipo="alerta">Todavía no estás habilitado. <Link href="/envios/conductor" className="font-bold underline">Mirá qué te falta</Link>.</Aviso>}
      </div>

      {mias.length > 0 && (
        <section className="mb-6 space-y-3">
          <h2 className="text-lg font-extrabold text-violeta">Tus rutas</h2>
          {mias.map((r) => (
            <article key={r.id} className="tarjeta space-y-3 p-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-lg font-extrabold text-violeta">{r.codigo} · {gs(r.pago_conductor_gs)}</p>
                  <p className="text-[13px] text-carbon-500">{fmtFecha(r.fecha)} · {r.bloque} · retiro {hora(r.retiro_desde)}–{hora(r.retiro_hasta)} · entregar hasta {hora(r.entrega_hasta)}</p>
                  {r.vehiculo && <p className="text-[13px] text-carbon-500">Con {r.vehiculo}</p>}
                </div>
                <Etiqueta tono={ESTADOS_RUTA_PE[r.estado].tono}>{ESTADOS_RUTA_PE[r.estado].nombre}</Etiqueta>
              </div>
              <p className="text-[13px] text-carbon-500">{r.paquetes} paquetes · {r.paradas} paradas · unos {r.km} km · {duracion(r.minutos)}</p>
              <ol className="space-y-2">
                {r.lista.map((p) => (
                  <li key={`${p.tipo}-${p.codigo}`} className="flex items-start gap-3 rounded-xl bg-lavanda/50 p-3 text-sm">
                    <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-[12px] font-extrabold text-white ${p.tipo === 'retiro' ? 'bg-[#470A7F]' : 'bg-violeta'}`}>{p.orden}</span>
                    <div className="min-w-0 flex-1">
                      <p className="font-bold">{p.tipo === 'retiro' ? 'Retirar en' : 'Entregar a'} {p.nombre} <span className="font-normal text-carbon-500">· {p.codigo}{p.fragil ? ' · frágil' : ''}</span></p>
                      <p className="text-[13px] text-carbon-500">{p.direccion}{p.ciudad && `, ${p.ciudad}`}{p.referencia && ` · ${p.referencia}`}</p>
                    </div>
                    <a href={linkNavegar(p.lat, p.lng)} target="_blank" rel="noreferrer" className="flex shrink-0 items-center gap-1 text-[12px] font-bold text-violeta">
                      <Navigation className="h-4 w-4" /> Google Maps
                    </a>
                  </li>
                ))}
              </ol>
              <p className="text-[12px] text-carbon-500">El teléfono del destinatario, el escaneo de paquetes y el código de entrega llegan con la próxima versión de la app del conductor.</p>
              {r.estado === 'asignada' && (
                <BotonAccion accion={soltarRuta} args={[r.id]} texto="Ya no puedo hacer esta ruta" clase="text-[13px] font-bold text-error" pedirTexto="Contanos por qué (la ruta vuelve a quedar disponible para otro conductor)" />
              )}
            </article>
          ))}
        </section>
      )}

      <section className="space-y-3">
        <h2 className="text-lg font-extrabold text-violeta">Disponibles</h2>
        {!disponibles.length && <p className="tarjeta p-5 text-sm text-carbon-500">Ahora no hay rutas. Te avisamos con una notificación cuando se publique una.</p>}
        <div className="grid gap-3 md:grid-cols-2">
          {disponibles.map((r) => (
            <article key={r.id} className="tarjeta space-y-3 p-5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-[13px] font-semibold text-carbon-500">{r.codigo} · {fmtFecha(r.fecha)} · {r.bloque}</p>
                  <p className="text-2xl font-extrabold text-violeta">{gs(r.pago_conductor_gs)}</p>
                </div>
                {r.prueba && <Etiqueta tono="alerta">Prueba</Etiqueta>}
              </div>
              <ul className="space-y-1 text-sm">
                <li className="flex items-center gap-2"><Clock className="h-4 w-4 text-violeta" /> Retiro {hora(r.retiro_desde)}–{hora(r.retiro_hasta)} · entregar hasta {hora(r.entrega_hasta)}</li>
                <li className="flex items-center gap-2"><MapPin className="h-4 w-4 text-violeta" /> Sale de {r.primer_retiro ?? '—'}</li>
                <li className="flex items-center gap-2"><Route className="h-4 w-4 text-violeta" /> {r.zona || 'Asunción y Central'} · unos {r.km} km · {duracion(r.minutos)}</li>
                <li className="flex items-center gap-2"><Package className="h-4 w-4 text-violeta" /> {r.paquetes} paquetes · {r.paradas} paradas · {r.volumen_l} litros · {r.peso_kg} kg{r.tipo_minimo && ` · desde ${r.tipo_minimo}`}</li>
              </ul>
              <Aceptar ruta={r} />
            </article>
          ))}
        </div>
      </section>
    </>
  );
}
