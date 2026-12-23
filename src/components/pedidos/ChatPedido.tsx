'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Bike, CalendarClock, Check, ChevronDown, ExternalLink, Flag, Loader2, MapPin, MessageCircle, PackageCheck, Phone, Send, ShieldAlert } from 'lucide-react';
import { crearClienteNavegador } from '@/lib/supabase/client';
import { fechaHora } from '@/lib/format';
import { MapaPin } from '@/components/envios/Mapa';
import { esEnvioLocal, linkMapa, textoAviso, type PasoChat, type ResultadoEnvio, type Ubicaciones } from '@/lib/chat';
import { GuiaPasos } from './GuiaPasos';

export type Mensaje = {
  id: number;
  rol: string;
  texto: string;
  creado_en: string;
  autor?: string | null;
  // 0087 (pueden faltar si la migración no corrió)
  tipo?: string;
  datos?: Record<string, unknown>;
};

const NOMBRE: Record<string, string> = { comprador: 'Comprador', vendedor: 'Vendedor', pasamanos: 'Pasamanos' };
type Panel = null | 'horario' | 'viaje' | 'encuentro' | 'telefono' | 'reportar';

/**
 * Chat del pedido (0042): comprador, vendedor y Pasamanos. Se abre con el pago aprobado y se cierra
 * 15 días después de la entrega. Pasamanos lo puede leer.
 * 0086: filtro de datos de contacto (chat_pedido_enviar), tiempo real y marca de leído para la bandeja Mensajes.
 * 0087: en Moto Bolt, Uber Envíos y entrega en mano coordinan solos con tarjetas: ubicaciones, horario,
 * "ya pedí el Bolt/Uber", punto de encuentro, compartir el número para este envío y avisos rápidos.
 * 0102: chat guiado (GuiaPasos): barra de 5 pasos y un botón grande para quien le toca; lo demás va en "Más opciones".
 */
export function ChatPedido({
  pedidoId,
  yo,
  inicial,
  abierto,
  plegado = false,
  titulo = 'Chat del pedido',
  metodo,
}: {
  pedidoId: string;
  yo: 'comprador' | 'vendedor' | 'pasamanos';
  inicial: Mensaje[];
  abierto: boolean;
  plegado?: boolean;
  titulo?: string;
  /** Método de envío del pedido: si es local, aparecen las tarjetas para coordinar */
  metodo?: string;
}) {
  const [mensajes, setMensajes] = useState<Mensaje[]>(inicial);
  const [texto, setTexto] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState<string | null>(null);
  const [visible, setVisible] = useState(!plegado);
  const [ubic, setUbic] = useState<Ubicaciones | null>(null);
  const [panel, setPanel] = useState<Panel>(null);
  const [campo, setCampo] = useState('');
  const [pin, setPin] = useState<{ lat: number | null; lng: number | null }>({ lat: null, lng: null });
  const [reportado, setReportado] = useState(false);
  const [pasos, setPasos] = useState<PasoChat | null>(null);
  const [mas, setMas] = useState(false);
  const [fotos, setFotos] = useState<Record<string, string>>({});
  const caja = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const local = esEnvioLocal(metodo);
  const participa = yo !== 'pasamanos';

  const cargarPasos = useCallback(async () => {
    if (!local) return;
    // Sin la migración 0102 la función no existe: queda el chat de antes, sin pasos
    const { data } = await crearClienteNavegador().rpc('chat_pasos', { p_pedido: pedidoId });
    setPasos((data as PasoChat | null) ?? null);
  }, [local, pedidoId]);

  const cargar = useCallback(async () => {
    const { data } = await crearClienteNavegador().from('pedido_mensajes').select('*').eq('pedido_id', pedidoId).order('creado_en');
    if (data) setMensajes(data as Mensaje[]);
    cargarPasos();
  }, [pedidoId, cargarPasos]);

  useEffect(() => {
    if (visible && abierto) cargarPasos();
  }, [visible, abierto, cargarPasos]);

  // Fotos de "Paquete listo" (bucket privado entregas): URLs firmadas por una hora
  const rutasFotos = mensajes.filter((m) => m.tipo === 'listo' && m.datos?.foto).map((m) => String(m.datos?.foto));
  const faltanFotos = rutasFotos.filter((r) => !fotos[r]).join('|');
  useEffect(() => {
    if (!visible || !faltanFotos) return;
    crearClienteNavegador()
      .storage.from('entregas')
      .createSignedUrls(faltanFotos.split('|'), 3600)
      .then(({ data }) => {
        if (data) setFotos((f) => ({ ...f, ...Object.fromEntries(data.filter((d) => d.path && d.signedUrl).map((d) => [d.path!, d.signedUrl])) }));
      });
  }, [visible, faltanFotos]);

  useEffect(() => {
    if (!visible) return;
    const supabase = crearClienteNavegador();
    // Marca leído (0086; si la migración no corrió, no pasa nada) y escucha mensajes nuevos o cambios en tiempo real
    const leer = () => supabase.rpc('pedido_chat_marcar_leido', { p_pedido: pedidoId }).then(() => router.refresh());
    leer();
    const canal = supabase
      .channel(`pedido-${pedidoId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'pedido_mensajes', filter: `pedido_id=eq.${pedidoId}` }, (p) => {
        const m = p.new as Mensaje;
        if (!m?.id) return;
        setMensajes((prev) => (prev.some((x) => x.id === m.id) ? prev.map((x) => (x.id === m.id ? m : x)) : [...prev, m]));
        if (m.rol !== yo) leer();
        cargarPasos();
      })
      .subscribe();
    const t = setInterval(cargar, 20000);
    return () => {
      clearInterval(t);
      supabase.removeChannel(canal);
    };
  }, [visible, cargar, cargarPasos, pedidoId, yo, router]);

  // Ubicaciones para coordinar (solo envíos locales con el chat abierto)
  useEffect(() => {
    if (!visible || !local || !abierto) return;
    crearClienteNavegador()
      .rpc('pedido_ubicaciones', { p_pedido: pedidoId })
      .then(({ data }) => setUbic((data as Ubicaciones | null) ?? null));
  }, [visible, local, abierto, pedidoId]);

  // Baja al último mensaje dentro de la caja (sin mover la página)
  useEffect(() => {
    if (visible && caja.current) caja.current.scrollTop = caja.current.scrollHeight;
  }, [mensajes.length, visible]);

  async function accion(fn: string, args: Record<string, unknown>, cerrar = true) {
    setEnviando(true);
    setError('');
    const { error: e } = await crearClienteNavegador().rpc(fn, args);
    if (e) setError(e.message);
    else {
      if (cerrar) {
        setPanel(null);
        setCampo('');
      }
      await cargar();
    }
    setEnviando(false);
    return !e;
  }

  async function enviar() {
    if (!texto.trim()) return;
    setEnviando(true);
    setError('');
    const supabase = crearClienteNavegador();
    let { data, error: e } = await supabase.rpc('chat_pedido_enviar', { p_pedido: pedidoId, p_texto: texto });
    // Sin la migración 0086 todavía: la función vieja
    if (e && /chat_pedido_enviar/.test(e.message)) ({ data, error: e } = await supabase.rpc('chat_enviar', { p_pedido: pedidoId, p_texto: texto }));
    if (e) setError(e.message);
    else {
      setAviso(data && typeof data === 'object' ? textoAviso({ ...(data as ResultadoEnvio), bloqueado: false }) : null);
      setTexto('');
      await cargar();
    }
    setEnviando(false);
  }

  async function abrirTelefono() {
    setPanel('telefono');
    const { data } = await crearClienteNavegador().rpc('chat_mi_telefono', { p_pedido: pedidoId });
    setCampo(typeof data === 'string' ? data : '');
  }

  if (!visible)
    return (
      <button type="button" onClick={() => { setVisible(true); cargar(); }} className="chip gap-1">
        <MessageCircle className="h-4 w-4" /> {titulo} {mensajes.length > 0 && `(${mensajes.length})`}
      </button>
    );

  const app = metodo === 'moto_bolt' ? 'Bolt' : metodo === 'uber_envios' ? 'Uber' : null;
  const enMano = metodo === 'entrega_en_mano';
  const coordinando = local && abierto && participa && !['entregado', 'cancelado'].includes(ubic?.estado ?? '');
  const guiado = local && abierto && !!pasos && pasos.paso < 6;

  return (
    <div className="rounded-2xl border border-violeta-100 bg-white p-3 text-sm">
      <p className="mb-2 flex items-center gap-2 font-extrabold text-violeta">
        <MessageCircle className="h-4 w-4" /> {titulo}
      </p>

      {ubic && (ubic.retiro || ubic.entrega) && (
        <div className="mb-2 grid gap-2 sm:grid-cols-2">
          {ubic.retiro && <TarjetaLugar titulo={yo === 'pasamanos' ? 'Retiro (vendedor)' : 'Punto de retiro del vendedor'} l={ubic.retiro} />}
          {ubic.entrega && <TarjetaLugar titulo={yo === 'pasamanos' ? 'Entrega (comprador)' : 'Dónde lo recibe el comprador'} l={ubic.entrega} />}
        </div>
      )}

      <div ref={caja} className="max-h-80 space-y-2 overflow-y-auto pr-1">
        {!mensajes.length && (
          <p className="text-carbon-500">
            {abierto ? 'Todavía no hay mensajes. Usalo para acordar horario o punto de encuentro.' : 'El chat se abre cuando Pasamanos aprueba el pago.'}
          </p>
        )}
        {mensajes.map((m) => {
          const mio = m.rol === yo;
          if (m.tipo === 'aviso')
            return (
              <p key={m.id} className="mx-auto max-w-[92%] rounded-xl bg-lila/50 px-3 py-2 text-center text-[12px] text-violeta">
                {m.texto}
              </p>
            );
          return (
            <div key={m.id} className={`flex ${mio ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[85%] rounded-2xl px-3 py-2 ${mio ? 'bg-violeta text-white' : m.rol === 'pasamanos' ? 'bg-lila/60 text-violeta' : 'bg-lavanda text-carbon'}`}>
                {!mio && <p className="text-[11px] font-bold opacity-80">{NOMBRE[m.rol] ?? m.rol}</p>}
                <Contenido m={m} mio={mio} foto={m.datos?.foto ? fotos[String(m.datos.foto)] : undefined} />
                {m.tipo === 'horario' && m.datos?.estado === 'propuesto' && !mio && participa && abierto && (
                  <div className="mt-2 flex gap-1.5">
                    <button type="button" disabled={enviando} onClick={() => accion('chat_responder_horario', { p_mensaje: m.id, p_acepta: true })} className="btn-primario h-8 px-3 text-[12px]">
                      <Check className="h-3.5 w-3.5" /> Confirmar
                    </button>
                    <button type="button" disabled={enviando} onClick={() => accion('chat_responder_horario', { p_mensaje: m.id, p_acepta: false })} className="btn-secundario h-8 px-3 text-[12px]">
                      No me queda
                    </button>
                  </div>
                )}
                <p className={`mt-0.5 text-right text-[10px] ${mio ? 'text-white/70' : 'text-carbon-500'}`}>{fechaHora(m.creado_en)}</p>
              </div>
            </div>
          );
        })}
      </div>

      {guiado && pasos && (
        <GuiaPasos
          pedidoId={pedidoId}
          yo={yo}
          pasos={pasos}
          mensajes={mensajes}
          ubic={ubic}
          enviando={enviando}
          accion={(fn, args) => accion(fn, args)}
          abrirEncuentro={() => {
            setMas(true);
            setPanel('encuentro');
            setCampo('');
          }}
        />
      )}
      {coordinando && guiado && (
        <button type="button" onClick={() => setMas(!mas)} className="mt-2 inline-flex items-center gap-1 text-[12px] font-semibold text-violeta">
          Más opciones <ChevronDown className={`h-3.5 w-3.5 transition ${mas ? 'rotate-180' : ''}`} />
        </button>
      )}
      {coordinando && (!guiado || mas) && (
        <div className="mt-2 space-y-2 border-t border-violeta-100 pt-2">
          <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
            <button type="button" onClick={() => { setPanel(panel === 'horario' ? null : 'horario'); setCampo(''); }} className={`chip shrink-0 whitespace-nowrap ${panel === 'horario' ? 'chip-activo' : ''}`}>
              <CalendarClock className="h-4 w-4" /> Proponer horario
            </button>
            {app && (
              <button type="button" onClick={() => { setPanel(panel === 'viaje' ? null : 'viaje'); setCampo(''); }} className={`chip shrink-0 whitespace-nowrap ${panel === 'viaje' ? 'chip-activo' : ''}`}>
                <Bike className="h-4 w-4" /> Ya pedí el {app}
              </button>
            )}
            {enMano && (
              <button type="button" onClick={() => { setPanel(panel === 'encuentro' ? null : 'encuentro'); setCampo(''); }} className={`chip shrink-0 whitespace-nowrap ${panel === 'encuentro' ? 'chip-activo' : ''}`}>
                <MapPin className="h-4 w-4" /> Punto de encuentro
              </button>
            )}
            <button type="button" onClick={() => (panel === 'telefono' ? setPanel(null) : abrirTelefono())} className={`chip shrink-0 whitespace-nowrap ${panel === 'telefono' ? 'chip-activo' : ''}`}>
              <Phone className="h-4 w-4" /> Compartir mi número
            </button>
          </div>
          <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
            {(guiado ? ['saliendo', 'llegue', 'demora'] : yo === 'vendedor' ? ['saliendo', 'llegue', 'demora', 'entregado'] : ['saliendo', 'llegue', 'demora', 'recibido']).map((c) => (
              <button key={c} type="button" disabled={enviando} onClick={() => accion('chat_aviso_rapido', { p_pedido: pedidoId, p_codigo: c })} className="shrink-0 whitespace-nowrap rounded-full bg-lavanda px-3 py-1.5 text-[12px] font-semibold text-violeta">
                {RAPIDOS[c]}
              </button>
            ))}
          </div>

          {panel === 'horario' && (
            <Formulario
              etiqueta="¿Qué día y a qué hora?"
              placeholder="Ej.: hoy de 15 a 17 h"
              valor={campo}
              setValor={setCampo}
              enviando={enviando}
              boton="Proponer"
              onEnviar={() => accion('chat_proponer_horario', { p_pedido: pedidoId, p_texto: campo })}
            />
          )}
          {panel === 'viaje' && (
            <Formulario
              etiqueta={`Pegá el link de seguimiento que te da ${app} (opcional)`}
              placeholder={app === 'Bolt' ? 'https://bolt.eu/…' : 'https://…uber.com/…'}
              valor={campo}
              setValor={setCampo}
              enviando={enviando}
              boton="Avisar"
              onEnviar={() => accion('chat_viaje_pedido', { p_pedido: pedidoId, p_link: campo })}
            />
          )}
          {panel === 'encuentro' && (
            <div className="space-y-2">
              <p className="text-[12px] text-carbon-500">Tocá el mapa o arrastrá el pin hasta el lugar (un shopping, una plaza, una estación de servicio…).</p>
              <MapaPin lat={pin.lat} lng={pin.lng} onChange={(lat, lng) => setPin({ lat, lng })} alto={220} />
              <Formulario
                etiqueta="Referencia (opcional)"
                placeholder="Ej.: entrada principal del shopping"
                valor={campo}
                setValor={setCampo}
                enviando={enviando}
                boton="Proponer"
                deshabilitado={pin.lat == null}
                onEnviar={() => accion('chat_punto_encuentro', { p_pedido: pedidoId, p_lat: pin.lat, p_lng: pin.lng, p_texto: campo })}
              />
            </div>
          )}
          {panel === 'telefono' && (
            <div className="space-y-1">
              <p className="text-[12px] text-carbon-500">
                Solo si la app del envío te lo pide. Lo ve únicamente la otra persona de este pedido. Es la única forma de compartir un número en el chat.
              </p>
              <Formulario etiqueta="Tu número" placeholder="09xx xxx xxx" valor={campo} setValor={setCampo} enviando={enviando} boton="Compartir" onEnviar={() => accion('chat_compartir_telefono', { p_pedido: pedidoId, p_numero: campo })} />
            </div>
          )}
        </div>
      )}

      {abierto ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            enviar();
          }}
          className="mt-2 flex gap-2"
        >
          <input value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={1000} className="campo h-11 min-w-0 flex-1" placeholder="Escribí un mensaje" />
          <button className="btn-primario h-11 w-11 shrink-0 p-0" disabled={enviando || !texto.trim()} aria-label="Enviar">
            {enviando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          </button>
        </form>
      ) : (
        mensajes.length > 0 && <p className="mt-2 text-[12px] text-carbon-500">El chat está cerrado.</p>
      )}
      {aviso && (
        <p className="mt-2 flex items-start gap-2 rounded-xl bg-alerta-bg px-3 py-2 text-[13px] text-alerta">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" /> {aviso}
        </p>
      )}
      {error && <p className="mt-1 text-error">{error}</p>}
      <p className="mt-2 text-[11px] text-carbon-500">
        No compartas teléfonos ni cuentas: se tapan solos. Pasamanos puede leer este chat para ayudarte si hay un problema.
        {participa && !reportado && (
          <button type="button" onClick={() => setPanel(panel === 'reportar' ? null : 'reportar')} className="ml-1 inline-flex items-center gap-0.5 font-semibold underline">
            <Flag className="h-3 w-3" /> Reportar
          </button>
        )}
        {reportado && <span className="ml-1 font-semibold text-ok">Reporte enviado. Lo revisamos.</span>}
      </p>
      {panel === 'reportar' && (
        <div className="mt-2">
          <Formulario
            etiqueta="¿Qué pasó?"
            placeholder="Ej.: me pidió que le pague por fuera"
            valor={campo}
            setValor={setCampo}
            enviando={enviando}
            boton="Reportar"
            onEnviar={async () => {
              if (await accion('chat_reportar', { p_origen: 'pedido', p_ref: pedidoId, p_motivo: campo })) setReportado(true);
            }}
          />
        </div>
      )}
    </div>
  );
}

const RAPIDOS: Record<string, string> = {
  saliendo: '🚶 Estoy saliendo',
  llegue: '📍 Llegué',
  demora: '⏳ Me demoro',
  entregado: '📦 Ya lo entregué',
  recibido: '🙌 Ya lo recibí',
};

function Contenido({ m, mio, foto }: { m: Mensaje; mio: boolean; foto?: string }) {
  const d = (m.datos ?? {}) as Record<string, string | number | null>;
  const link = `inline-flex items-center gap-1 font-bold underline ${mio ? 'text-white' : 'text-violeta'}`;
  if (m.tipo === 'horario')
    return (
      <div>
        <p className="flex items-center gap-1 font-bold"><CalendarClock className="h-4 w-4" /> Horario propuesto</p>
        <p>{String(d.horario ?? '')}</p>
        <p className="text-[11px] opacity-80">
          {d.estado === 'confirmado' ? '✅ Confirmado' : d.estado === 'rechazado' ? '❌ No le quedó' : d.estado === 'reemplazado' ? 'Reemplazado por otra propuesta' : 'Esperando respuesta'}
        </p>
      </div>
    );
  if (m.tipo === 'listo')
    return (
      <div>
        <p className="flex items-center gap-1 font-bold"><PackageCheck className="h-4 w-4" /> Paquete listo</p>
        {foto ? (
          <a href={foto} target="_blank" rel="noreferrer">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={foto} alt="Foto del paquete" className="mt-1 max-h-48 rounded-xl object-cover" />
          </a>
        ) : (
          <p className="text-[12px] opacity-80">Con foto del paquete</p>
        )}
      </div>
    );
  if (m.tipo === 'viaje')
    return (
      <div>
        <p className="flex items-center gap-1 font-bold"><Bike className="h-4 w-4" /> Ya pedí el {String(d.app ?? 'envío')}</p>
        {d.chapa && <p>Chapa <b>{String(d.chapa)}</b></p>}
        {d.link && (
          <a href={String(d.link)} target="_blank" rel="noreferrer" className={link}>
            Seguir el viaje <ExternalLink className="h-3.5 w-3.5" />
          </a>
        )}
      </div>
    );
  if (m.tipo === 'encuentro')
    return (
      <div>
        <p className="flex items-center gap-1 font-bold"><MapPin className="h-4 w-4" /> Punto de encuentro</p>
        {d.texto && <p>{String(d.texto)}</p>}
        <a href={linkMapa(Number(d.lat), Number(d.lng))} target="_blank" rel="noreferrer" className={link}>
          Abrir en Google Maps <ExternalLink className="h-3.5 w-3.5" />
        </a>
      </div>
    );
  if (m.tipo === 'telefono')
    return (
      <div>
        <p className="flex items-center gap-1 font-bold"><Phone className="h-4 w-4" /> Número para este envío</p>
        <a href={`tel:${String(d.numero ?? '')}`} className={link}>{String(d.numero ?? '')}</a>
      </div>
    );
  return <p className="whitespace-pre-wrap break-words">{m.texto}</p>;
}

function TarjetaLugar({ titulo, l }: { titulo: string; l: NonNullable<Ubicaciones['retiro']> }) {
  const texto = [l.direccion, l.barrio, l.ciudad].filter(Boolean).join(', ');
  return (
    <div className="rounded-xl bg-lavanda px-3 py-2">
      <p className="flex items-center gap-1 text-[12px] font-bold text-violeta"><MapPin className="h-3.5 w-3.5" /> {titulo}</p>
      {texto && <p className="text-[13px] text-carbon">{texto}</p>}
      {l.referencia && <p className="text-[12px] text-carbon-500">{l.referencia}</p>}
      {l.lat != null && l.lng != null ? (
        <a href={linkMapa(l.lat, l.lng)} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-[12px] font-bold text-violeta underline">
          Abrir en Google Maps <ExternalLink className="h-3 w-3" />
        </a>
      ) : (
        <p className="text-[12px] text-carbon-500">Todavía sin punto en el mapa: pedilo por este chat.</p>
      )}
    </div>
  );
}

function Formulario({
  etiqueta,
  placeholder,
  valor,
  setValor,
  enviando,
  boton,
  onEnviar,
  deshabilitado = false,
}: {
  etiqueta: string;
  placeholder: string;
  valor: string;
  setValor: (v: string) => void;
  enviando: boolean;
  boton: string;
  onEnviar: () => void;
  deshabilitado?: boolean;
}) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onEnviar();
      }}
    >
      <label className="text-[12px] font-semibold text-carbon-500">{etiqueta}</label>
      <div className="mt-1 flex gap-2">
        <input value={valor} onChange={(e) => setValor(e.target.value)} maxLength={300} className="campo h-10 min-w-0 flex-1" placeholder={placeholder} />
        <button className="btn-primario h-10 shrink-0 px-4 text-[13px]" disabled={enviando || deshabilitado}>
          {enviando ? <Loader2 className="h-4 w-4 animate-spin" /> : boton}
        </button>
      </div>
    </form>
  );
}

