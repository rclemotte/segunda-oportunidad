'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Flag, ImagePlus, Loader2, Send, ShieldAlert, X } from 'lucide-react';
import { crearClienteNavegador } from '@/lib/supabase/client';
import { comprimirImagen, idAleatorio } from '@/lib/imagen';
import {
  ATAJOS_COMPRADOR,
  ATAJOS_VENDEDOR,
  AVISO_FIJO,
  FOTOS_POR_DIA,
  horaMensaje,
  textoAviso,
  type MensajeConsulta,
  type ResultadoEnvio,
  type RolChat,
} from '@/lib/chat';

const NOMBRE: Record<RolChat, string> = { comprador: 'Comprador', vendedor: 'Vendedor', pasamanos: 'Pasamanos' };
const COLUMNAS = 'id, autor, rol, texto, fotos, tapado, creado_en';

function diaPy(iso: string | Date) {
  return new Date(iso).toLocaleDateString('es-PY', { timeZone: 'America/Asuncion' });
}

/**
 * Conversación de una consulta antes de comprar (0086). Mensajes en tiempo real (Supabase Realtime,
 * con un repaso cada 20 s por si la conexión se corta), fotos privadas (hasta 3 por día por persona)
 * y el aviso cuando el filtro tapa datos de contacto.
 */
export function ChatConsulta({
  consultaId,
  uid,
  yo,
  inicial,
  fotosIniciales,
  abierta,
  bloqueado,
  nombres,
}: {
  consultaId: string;
  uid: string;
  yo: RolChat;
  inicial: MensajeConsulta[];
  fotosIniciales: Record<string, string>;
  abierta: boolean;
  bloqueado: boolean;
  nombres: { comprador: string; vendedor: string };
}) {
  const [mensajes, setMensajes] = useState<MensajeConsulta[]>(inicial);
  const [urls, setUrls] = useState<Record<string, string>>(fotosIniciales);
  const [texto, setTexto] = useState('');
  const [archivos, setArchivos] = useState<File[]>([]);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState<string | null>(null);
  const [bloq, setBloq] = useState(bloqueado);
  const [reporte, setReporte] = useState<null | 'abierto' | 'enviado'>(null);
  const [motivo, setMotivo] = useState('');
  const caja = useRef<HTMLDivElement>(null);
  const elegir = useRef<HTMLInputElement>(null);
  const supabase = useRef(crearClienteNavegador()).current;
  const router = useRouter();
  // Marca leída la conversación y sus avisos, y actualiza los contadores del encabezado
  const leer = useCallback(
    () => supabase.rpc('consulta_marcar_leida', { p_consulta: consultaId }).then(() => router.refresh()),
    [supabase, consultaId, router],
  );

  const fotosHoy = mensajes.filter((m) => m.autor === uid && diaPy(m.creado_en) === diaPy(new Date())).reduce((n, m) => n + m.fotos.length, 0);
  const quedanFotos = Math.max(FOTOS_POR_DIA - fotosHoy, 0);

  const firmar = useCallback(
    async (lista: MensajeConsulta[]) => {
      const faltan = lista.flatMap((m) => m.fotos).filter((f) => !urls[f]);
      if (!faltan.length) return;
      const { data } = await supabase.storage.from('chat').createSignedUrls(faltan, 3600);
      if (data) setUrls((u) => ({ ...u, ...Object.fromEntries(data.filter((d) => d.path).map((d) => [d.path!, d.signedUrl])) }));
    },
    [supabase, urls],
  );

  const recargar = useCallback(async () => {
    const { data } = await supabase.from('consulta_mensajes').select(COLUMNAS).eq('consulta_id', consultaId).order('creado_en');
    if (data) {
      setMensajes(data as MensajeConsulta[]);
      firmar(data as MensajeConsulta[]);
    }
  }, [supabase, consultaId, firmar]);

  // Tiempo real + repaso cada 20 s
  useEffect(() => {
    const canal = supabase
      .channel(`consulta-${consultaId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'consulta_mensajes', filter: `consulta_id=eq.${consultaId}` }, (p) => {
        const m = p.new as MensajeConsulta;
        setMensajes((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]));
        if (m.fotos?.length) firmar([m]);
        if (m.autor !== uid) leer();
      })
      .subscribe();
    const t = setInterval(recargar, 20000);
    return () => {
      clearInterval(t);
      supabase.removeChannel(canal);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [consultaId]);

  useEffect(() => {
    leer();
  }, [leer]);

  // Baja al último mensaje dentro de la caja del chat (sin mover la página)
  useEffect(() => {
    if (caja.current) caja.current.scrollTop = caja.current.scrollHeight;
  }, [mensajes.length]);

  async function enviar(textoAEnviar = texto) {
    if (!textoAEnviar.trim() && !archivos.length) return;
    setEnviando(true);
    setError('');
    try {
      const rutas: string[] = [];
      for (const a of archivos) {
        const blob = await comprimirImagen(a, 1280, 0.8);
        const ruta = `${consultaId}/${uid}/${idAleatorio()}.jpg`;
        const { error: e } = await supabase.storage.from('chat').upload(ruta, blob, { contentType: 'image/jpeg' });
        if (e) throw new Error('No se pudo subir la foto. Probá de nuevo.');
        rutas.push(ruta);
      }
      const { data, error: e } = await supabase.rpc('consulta_enviar', { p_consulta: consultaId, p_texto: textoAEnviar, p_fotos: rutas });
      if (e) throw new Error(e.message);
      const r = data as ResultadoEnvio;
      setAviso(textoAviso(r));
      if (r.bloqueado) setBloq(true);
      setTexto('');
      setArchivos([]);
      await recargar();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo enviar');
    }
    setEnviando(false);
  }

  const mios = mensajes.some((m) => m.autor === uid);
  const atajos = yo === 'comprador' ? ATAJOS_COMPRADOR : yo === 'vendedor' ? ATAJOS_VENDEDOR : [];
  const nombreDe = (r: RolChat) => (r === 'comprador' ? nombres.comprador : r === 'vendedor' ? nombres.vendedor : NOMBRE.pasamanos);

  return (
    <div className="flex flex-col rounded-2xl border border-violeta-100 bg-white">
      <p className="flex items-start gap-2 rounded-t-2xl bg-lavanda px-3 py-2 text-[12px] text-violeta">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" /> {AVISO_FIJO}
      </p>

      <div ref={caja} className="max-h-[55vh] min-h-[240px] space-y-2 overflow-y-auto p-3 text-sm">
        {!mensajes.length && (
          <p className="py-6 text-center text-carbon-500">
            {yo === 'comprador' ? 'Escribile al vendedor tu duda sobre la prenda.' : 'Todavía no hay mensajes.'}
          </p>
        )}
        {mensajes.map((m) => {
          const mio = m.autor === uid;
          return (
            <div key={m.id} className={`flex ${mio ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[85%] rounded-2xl px-3 py-2 ${mio ? 'bg-violeta text-white' : m.rol === 'pasamanos' ? 'bg-lila/60 text-violeta' : 'bg-lavanda text-carbon'}`}>
                {!mio && <p className="text-[11px] font-bold opacity-80">{nombreDe(m.rol)}</p>}
                {m.fotos.length > 0 && (
                  <div className="mb-1 mt-1 flex flex-wrap gap-1.5">
                    {m.fotos.map((f) =>
                      urls[f] ? (
                        <a key={f} href={urls[f]} target="_blank" rel="noreferrer" className="block">
                          <img src={urls[f]} alt="Foto del chat" className="h-28 w-28 rounded-xl object-cover" />
                        </a>
                      ) : (
                        <span key={f} className="grid h-28 w-28 place-items-center rounded-xl bg-white/30">
                          <Loader2 className="h-4 w-4 animate-spin" />
                        </span>
                      ),
                    )}
                  </div>
                )}
                {m.texto && <p className="whitespace-pre-wrap break-words">{m.texto}</p>}
                <p className={`mt-0.5 text-right text-[10px] ${mio ? 'text-white/70' : 'text-carbon-500'}`}>
                  {m.tapado && 'datos tapados · '}
                  {horaMensaje(m.creado_en)}
                </p>
              </div>
            </div>
          );
        })}
      </div>

      {aviso && (
        <p className="mx-3 mb-2 flex items-start gap-2 rounded-xl bg-alerta-bg px-3 py-2 text-[13px] text-alerta">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" /> {aviso}
        </p>
      )}

      {!abierta ? null : bloq ? (
        <p className="m-3 rounded-xl bg-alerta-bg px-3 py-2 text-[13px] text-alerta">
          Tu chat de consultas está bloqueado por compartir datos de contacto. Escribinos a info@pasamanos.com.py para revisarlo.
        </p>
      ) : (
        <div className="border-t border-violeta-100 p-3">
          {!mios && atajos.length > 0 && (
            <div className="-mx-1 mb-2 flex gap-1.5 overflow-x-auto px-1 pb-1">
              {atajos.map((a) => (
                <button key={a} type="button" disabled={enviando} onClick={() => (a.endsWith(':') ? setTexto(a + ' ') : enviar(a))} className="chip shrink-0 whitespace-nowrap">
                  {a}
                </button>
              ))}
            </div>
          )}
          {archivos.length > 0 && (
            <div className="mb-2 flex gap-2">
              {archivos.map((a, i) => (
                <span key={i} className="relative">
                  <img src={URL.createObjectURL(a)} alt="" className="h-16 w-16 rounded-lg object-cover" />
                  <button type="button" onClick={() => setArchivos((x) => x.filter((_, j) => j !== i))} className="absolute -right-1.5 -top-1.5 grid h-5 w-5 place-items-center rounded-full bg-carbon text-white" aria-label="Quitar foto">
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              enviar();
            }}
            className="flex gap-2"
          >
            <input
              ref={elegir}
              type="file"
              accept="image/*"
              multiple
              hidden
              onChange={(e) => {
                const nuevos = Array.from(e.target.files ?? []);
                setArchivos((x) => [...x, ...nuevos].slice(0, quedanFotos));
                if (nuevos.length + archivos.length > quedanFotos) setError(`Podés mandar hasta ${FOTOS_POR_DIA} fotos por día en este chat.`);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => (quedanFotos - archivos.length > 0 ? elegir.current?.click() : setError(`Ya mandaste ${FOTOS_POR_DIA} fotos hoy en este chat. Mañana podés mandar más.`))}
              className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-violeta-100 text-violeta"
              aria-label="Agregar foto"
              title={`Fotos: te quedan ${quedanFotos} hoy`}
            >
              <ImagePlus className="h-5 w-5" />
            </button>
            <input value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={1000} className="campo h-11 min-w-0 flex-1" placeholder="Escribí un mensaje" />
            <button className="btn-primario h-11 w-11 shrink-0 p-0" disabled={enviando || (!texto.trim() && !archivos.length)} aria-label="Enviar">
              {enviando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            </button>
          </form>
          <p className="mt-1 text-[11px] text-carbon-500">Fotos: te quedan {quedanFotos} hoy. Pasamanos puede leer este chat para cuidarte.</p>
        </div>
      )}
      {error && <p className="px-3 pb-3 text-[13px] text-error">{error}</p>}
      {yo !== 'pasamanos' && (
        <div className="px-3 pb-3 text-[12px] text-carbon-500">
          {reporte === 'enviado' ? (
            <span className="font-semibold text-ok">Reporte enviado. Lo revisamos.</span>
          ) : reporte === 'abierto' ? (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const { error: er } = await supabase.rpc('chat_reportar', { p_origen: 'consulta', p_ref: consultaId, p_motivo: motivo });
                if (er) setError(er.message);
                else setReporte('enviado');
              }}
              className="flex gap-2"
            >
              <input value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={500} className="campo h-9 min-w-0 flex-1" placeholder="¿Qué pasó? Ej.: me pidió pagar por fuera" />
              <button className="btn-secundario h-9 shrink-0 px-3 text-[12px]" disabled={motivo.trim().length < 3}>Reportar</button>
            </form>
          ) : (
            <button type="button" onClick={() => setReporte('abierto')} className="inline-flex items-center gap-1 font-semibold underline">
              <Flag className="h-3 w-3" /> Reportar esta conversación
            </button>
          )}
        </div>
      )}
    </div>
  );
}
