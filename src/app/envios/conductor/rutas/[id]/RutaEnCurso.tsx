'use client';

import { useCallback, useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { CheckCircle2, Loader2, MapPin, MessageCircle, Navigation, Phone, QrCode, Undo2 } from 'lucide-react';
import { gs } from '@/lib/format';
import { linkNavegar } from '@/lib/rutas';
import { linkWhatsapp } from '@/lib/whatsapp';
import { duracion, hora, type MiRuta, type ParadaConductor } from '@/lib/enviosPropios';
import { Aviso } from '@/components/ui/Aviso';
import { SubirArchivos } from '@/components/enviosPropios/SubirArchivos';
import { Escaner, puedeEscanear } from './Escaner';
import { devolver, entregaFallida, entregar, finalizarRuta, iniciarRuta, noRetirado, posicion, retirar } from '../actions';

type Gps = { lat: number | null; lng: number | null };
const SIN_GPS: Gps = { lat: null, lng: null };

const MOTIVOS = ['No había nadie', 'La dirección no existe o está mal', 'No quiso recibir', 'No tenía el código', 'Zona insegura', 'Otro'];

/** Ubicación actual (si el conductor la permite). Nunca bloquea: sin GPS sigue igual. */
function ubicacion(): Promise<Gps> {
  return new Promise((ok) => {
    if (!navigator.geolocation) return ok(SIN_GPS);
    navigator.geolocation.getCurrentPosition(
      (p) => ok({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => ok(SIN_GPS),
      { enableHighAccuracy: true, timeout: 6000, maximumAge: 30000 },
    );
  });
}

export function RutaEnCurso({ ruta, usuarioId }: { ruta: MiRuta; usuarioId: string }) {
  const router = useRouter();
  const [pendiente, start] = useTransition();
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');
  const [escaneando, setEscaneando] = useState(false);
  const [codigo, setCodigo] = useState('');
  const [gpsActivo, setGpsActivo] = useState(false);
  const ultimo = useRef(0);
  const enCurso = ruta.estado === 'en_curso';

  // GPS: solo con la ruta en curso y la pantalla abierta, un punto cada 30 segundos como mucho
  useEffect(() => {
    if (!enCurso || !navigator.geolocation) return;
    const id = navigator.geolocation.watchPosition(
      (p) => {
        setGpsActivo(true);
        if (Date.now() - ultimo.current < 30000) return;
        ultimo.current = Date.now();
        posicion(ruta.id, p.coords.latitude, p.coords.longitude, p.coords.accuracy ?? null);
      },
      () => setGpsActivo(false),
      { enableHighAccuracy: true, maximumAge: 15000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  }, [enCurso, ruta.id]);

  const correr = useCallback((f: () => Promise<{ error?: string }>, exito?: string) => {
    setError('');
    setOk('');
    start(async () => {
      const r = await f();
      if (r.error) setError(r.error);
      else if (exito) setOk(exito);
      router.refresh();
    });
  }, [router]);

  const retirarCodigo = useCallback((texto: string) => {
    setEscaneando(false);
    correr(async () => {
      const r = await retirar(ruta.id, texto, [], await ubicacion());
      if (!r.error && r.dato) setOk(`Retiraste ${r.dato.codigo} (para ${r.dato.destinatario}). Faltan ${r.dato.pendientes}.`);
      setCodigo('');
      return { error: r.error };
    });
  }, [correr, ruta.id]);

  const retiros = ruta.lista.filter((p) => p.tipo === 'retiro');
  const entregas = ruta.lista.filter((p) => p.tipo === 'entrega' && p.estado !== 'no_retirado');
  const retirosPend = retiros.filter((p) => p.estado === 'pendiente');
  const entregasPend = entregas.filter((p) => p.envio_estado === 'retirado' || p.envio_estado === 'entrega_fallida');
  const hechas = entregas.filter((p) => p.estado === 'hecha').length;
  const todoListo = enCurso && retirosPend.length === 0 && entregasPend.length === 0;

  return (
    <div className="space-y-4">
      {escaneando && <Escaner onLeer={retirarCodigo} onCerrar={() => setEscaneando(false)} />}

      <section className="tarjeta space-y-2 p-5">
        <p className="text-2xl font-extrabold text-violeta">{gs(ruta.pago_conductor_gs)}</p>
        <p className="text-[13px] text-carbon-500">Retiro {hora(ruta.retiro_desde)}–{hora(ruta.retiro_hasta)} · entregar hasta {hora(ruta.entrega_hasta)} · {ruta.paquetes} paquetes · unos {ruta.km} km · {duracion(ruta.minutos)}</p>
        {enCurso && (
          <p className={`flex items-center gap-2 text-[13px] font-semibold ${gpsActivo ? 'text-ok' : 'text-alerta'}`}>
            <MapPin className="h-4 w-4" /> {gpsActivo ? 'Compartiendo tu ubicación mientras esta pantalla esté abierta' : 'Activá la ubicación para que el destinatario vea que vas en camino'}
          </p>
        )}
        {ruta.estado === 'asignada' && (
          <button className="btn-primario h-12 w-full" disabled={pendiente} onClick={() => correr(async () => iniciarRuta(ruta.id, await ubicacion()), 'Ruta iniciada. Empezá por los retiros.')}>
            {pendiente ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Iniciar ruta'}
          </button>
        )}
      </section>

      {error && <Aviso tipo="error">{error}</Aviso>}
      {ok && <Aviso tipo="ok">{ok}</Aviso>}

      <section className="tarjeta space-y-3 p-5">
        <h2 className="text-lg font-extrabold text-violeta">1. Retirar ({retiros.length - retirosPend.length}/{retiros.length})</h2>
        {enCurso && retirosPend.length > 0 && (
          <div className="space-y-2 rounded-2xl bg-lavanda p-3">
            {puedeEscanear() && (
              <button className="btn-primario h-12 w-full" onClick={() => setEscaneando(true)} disabled={pendiente}><QrCode className="h-5 w-5" /> Escanear etiqueta</button>
            )}
            <div className="flex gap-2">
              <input className="campo h-11 flex-1 uppercase" placeholder="PE000123" value={codigo} onChange={(e) => setCodigo(e.target.value)} />
              <button className="btn-secundario h-11 px-4" disabled={pendiente || !codigo.trim()} onClick={() => retirarCodigo(codigo)}>Retirar</button>
            </div>
            <p className="text-[12px] text-carbon-500">Solo podés llevar paquetes de esta ruta. Si el código no es de la ruta, no lo cargues.</p>
          </div>
        )}
        <ul className="space-y-2">
          {retiros.map((p) => (
            <li key={`r-${p.codigo}`} className="flex items-start gap-3 rounded-xl bg-carbon/[0.03] p-3 text-sm">
              <Estado p={p} />
              <div className="min-w-0 flex-1">
                <p className="font-bold">{p.nombre} <span className="font-normal text-carbon-500">· {p.codigo}{p.fragil ? ' · frágil' : ''}</span></p>
                <p className="text-[13px] text-carbon-500">{p.direccion}{p.ciudad && `, ${p.ciudad}`}</p>
                {enCurso && p.estado === 'pendiente' && p.envio_id && (
                  <button className="mt-1 text-[12px] font-bold text-error" disabled={pendiente} onClick={() => {
                    const m = prompt('¿Qué pasó? (el paquete va en la próxima ruta)');
                    if (m) correr(async () => noRetirado(ruta.id, p.envio_id as string, m, await ubicacion()));
                  }}>No me lo dieron</button>
                )}
              </div>
              <Contacto p={p} />
            </li>
          ))}
        </ul>
      </section>

      <section className="tarjeta space-y-3 p-5">
        <h2 className="text-lg font-extrabold text-violeta">2. Entregar ({hechas}/{entregas.length})</h2>
        <p className="text-[12px] text-carbon-500">Pedile al destinatario su código de 6 dígitos solo cuando tenga el paquete en la mano. Vos no lo ves: lo tiene él.</p>
        <ul className="space-y-3">
          {entregas.map((p) => (
            <Entrega key={`e-${p.codigo}`} p={p} rutaId={ruta.id} usuarioId={usuarioId} enCurso={enCurso} pendiente={pendiente} correr={correr} />
          ))}
        </ul>
      </section>

      {todoListo && (
        <button className="btn-lima h-12 w-full" disabled={pendiente} onClick={() => correr(() => finalizarRuta(ruta.id), 'Ruta terminada. ¡Gracias!')}>
          <CheckCircle2 className="h-5 w-5" /> Terminar ruta
        </button>
      )}
    </div>
  );
}

function Estado({ p }: { p: ParadaConductor }) {
  const c = p.estado === 'hecha' ? 'bg-ok' : p.estado === 'fallida' ? 'bg-error' : p.estado === 'devuelta' || p.estado === 'no_retirado' ? 'bg-carbon-300' : 'bg-violeta';
  return <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-[12px] font-extrabold text-white ${c}`}>{p.estado === 'hecha' ? '✓' : p.orden}</span>;
}

function Contacto({ p }: { p: ParadaConductor }) {
  const wa = linkWhatsapp(p.telefono);
  return (
    <div className="flex shrink-0 flex-col items-end gap-1 text-[12px] font-bold text-violeta">
      <a href={linkNavegar(p.lat, p.lng)} target="_blank" rel="noreferrer" className="flex items-center gap-1"><Navigation className="h-4 w-4" /> Ir</a>
      {p.telefono && <a href={`tel:${p.telefono.replace(/[^\d+]/g, '')}`} className="flex items-center gap-1"><Phone className="h-4 w-4" /> Llamar</a>}
      {wa && <a href={wa} target="_blank" rel="noreferrer" className="flex items-center gap-1"><MessageCircle className="h-4 w-4" /> WhatsApp</a>}
    </div>
  );
}

function Entrega({ p, rutaId, usuarioId, enCurso, pendiente, correr }: {
  p: ParadaConductor; rutaId: string; usuarioId: string; enCurso: boolean; pendiente: boolean;
  correr: (f: () => Promise<{ error?: string }>, exito?: string) => void;
}) {
  const [cod, setCod] = useState('');
  const [fotos, setFotos] = useState<string[]>([]);
  const [fallo, setFallo] = useState(false);
  const [motivo, setMotivo] = useState(MOTIVOS[0]);
  const enMano = p.envio_estado === 'retirado';
  const envio = p.envio_id as string;

  return (
    <li className="space-y-2 rounded-xl bg-carbon/[0.03] p-3 text-sm">
      <div className="flex items-start gap-3">
        <Estado p={p} />
        <div className="min-w-0 flex-1">
          <p className="font-bold">{p.nombre} <span className="font-normal text-carbon-500">· {p.codigo}{p.fragil ? ' · frágil' : ''}</span></p>
          <p className="text-[13px] text-carbon-500">{p.direccion}{p.ciudad && `, ${p.ciudad}`}{p.referencia && ` · ${p.referencia}`}</p>
          {p.disponibilidad && <p className="text-[12px] text-carbon-500">Puede recibir: {p.disponibilidad}</p>}
          {p.estado === 'hecha' && <p className="text-[12px] font-bold text-ok">Entregado</p>}
          {p.estado === 'devuelta' && <p className="text-[12px] font-bold text-carbon-500">Devuelto al comercio</p>}
          {p.envio_estado === 'en_ruta' && enCurso && <p className="text-[12px] text-alerta">Primero retiralo del comercio</p>}
        </div>
        <Contacto p={p} />
      </div>

      {enCurso && enMano && !fallo && (
        <div className="space-y-2">
          <div className="flex gap-2">
            <input className="campo h-11 flex-1 text-center font-mono text-lg tracking-[0.3em]" inputMode="numeric" maxLength={7} placeholder="······" value={cod} onChange={(e) => setCod(e.target.value)} />
            <button className="btn-primario h-11 px-4" disabled={pendiente || cod.replace(/\D/g, '').length !== 6}
              onClick={() => correr(async () => entregar(rutaId, envio, cod, fotos, await ubicacion()), `Entregaste ${p.codigo}.`)}>Entregar</button>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <SubirArchivos bucket="envios" usuarioId={usuarioId} prefijo={`entrega-${p.codigo}`} rutas={fotos} onChange={setFotos} max={2} texto="Foto (opcional)" />
            <button className="text-[12px] font-bold text-error" onClick={() => setFallo(true)}>No pude entregar</button>
          </div>
        </div>
      )}

      {enCurso && enMano && fallo && (
        <div className="space-y-2 rounded-xl bg-error-bg/60 p-3">
          <select className="campo h-10" value={motivo} onChange={(e) => setMotivo(e.target.value)}>
            {MOTIVOS.map((m) => <option key={m}>{m}</option>)}
          </select>
          <SubirArchivos bucket="envios" usuarioId={usuarioId} prefijo={`fallida-${p.codigo}`} rutas={fotos} onChange={setFotos} max={2} texto="Foto del lugar (obligatoria)" />
          <div className="flex gap-2">
            <button className="btn-secundario h-10 px-3 text-[13px]" onClick={() => setFallo(false)}>Volver</button>
            <button className="btn-primario h-10 flex-1 text-[13px]" disabled={pendiente || !fotos.length}
              onClick={() => correr(async () => entregaFallida(rutaId, envio, motivo, fotos, await ubicacion()), 'Quedó registrado. Devolvé el paquete al comercio.')}>Confirmar que no se pudo</button>
          </div>
        </div>
      )}

      {enCurso && p.envio_estado === 'entrega_fallida' && (
        <button className="btn-secundario h-10 w-full text-[13px]" disabled={pendiente}
          onClick={() => {
            if (confirm(`¿Ya devolviste ${p.codigo} en el comercio?`)) correr(async () => devolver(rutaId, envio, [], await ubicacion()), 'Devolución registrada.');
          }}>
          <Undo2 className="h-4 w-4" /> Lo devolví al comercio
        </button>
      )}
    </li>
  );
}
