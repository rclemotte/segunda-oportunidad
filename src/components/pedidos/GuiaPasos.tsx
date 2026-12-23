'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { Bike, Camera, Check, Copy, Loader2, MapPin, PackageCheck } from 'lucide-react';
import { crearClienteNavegador } from '@/lib/supabase/client';
import { comprimirImagen, idAleatorio } from '@/lib/imagen';
import { HORARIOS_RAPIDOS, LINK_APP, type PasoChat, type Ubicaciones } from '@/lib/chat';
import type { Mensaje } from './ChatPedido';

type Rol = 'comprador' | 'vendedor' | 'pasamanos';

/**
 * Chat del pedido guiado (0102): barra de 5 pasos y un solo botón grande para quien le toca.
 * 0 retiro (si falta) · 1 horario · 2 paquete listo con foto · 3 pedir la moto / punto de encuentro ·
 * 4 entregado al motorista · 5 recibí mi prenda.
 */
export function GuiaPasos({
  pedidoId,
  yo,
  pasos,
  mensajes,
  ubic,
  enviando,
  accion,
  abrirEncuentro,
}: {
  pedidoId: string;
  yo: Rol;
  pasos: PasoChat;
  mensajes: Mensaje[];
  ubic: Ubicaciones | null;
  enviando: boolean;
  accion: (fn: string, args: Record<string, unknown>) => Promise<boolean>;
  abrirEncuentro: () => void;
}) {
  const { paso, quien, metodo } = pasos;
  const enMano = metodo === 'entrega_en_mano';
  const app = metodo === 'moto_bolt' ? 'Bolt' : 'Uber';
  const meToca = quien === yo;
  const numeroPaso = Math.max(paso, 1);
  const [otro, setOtro] = useState('');
  const [link, setLink] = useState('');
  const [problema, setProblema] = useState<string | null>(null);

  const propuesta = [...mensajes].reverse().find((m) => m.tipo === 'horario' && m.datos?.estado === 'propuesto');
  const telVendedor = [...mensajes].reverse().find((m) => m.tipo === 'telefono' && m.rol === 'vendedor')?.datos?.numero as string | undefined;

  const quePasa = (() => {
    const otroRol = quien === 'vendedor' ? 'el vendedor' : 'el comprador';
    const tarea: Record<number, string> = {
      0: 'marcar el punto de retiro',
      1: quien === 'comprador' ? 'confirmar el horario' : 'decir cuándo está lista la prenda',
      2: 'preparar el paquete',
      3: enMano ? 'acordar el punto de encuentro' : `pedir el ${app}`,
      4: enMano ? 'entregarla en mano' : 'dársela al motorista',
      5: 'confirmar que la recibió',
    };
    if (yo === 'pasamanos') return `le toca al ${quien ?? 'vendedor'}: ${tarea[paso]}`;
    return meToca ? `Te toca: ${tarea[paso].replace('confirmar que la recibió', 'confirmar que la recibiste')}` : `Esperando a ${otroRol}: ${tarea[paso]}`;
  })();

  return (
    <div className="mt-2 rounded-2xl border border-violeta-100 bg-white p-3">
      <div className="flex gap-1" aria-label={`Paso ${numeroPaso} de 5`}>
        {[1, 2, 3, 4, 5].map((n) => (
          <span key={n} className={`h-1.5 flex-1 rounded-full ${n < numeroPaso ? 'bg-lima-600' : n === numeroPaso ? 'bg-violeta' : 'bg-violeta-100'}`} />
        ))}
      </div>
      <p className="mt-2 text-[12.5px] font-bold text-violeta">
        Paso {numeroPaso} de 5 · {quePasa}
      </p>

      {yo !== 'pasamanos' && (
        <div className="mt-2 space-y-2">
          {/* 0 · Falta el punto de retiro */}
          {paso === 0 &&
            (yo === 'vendedor' ? (
              <>
                <p className="text-[13px] text-carbon-500">El motorista necesita saber dónde pasar a buscarlo. Marcalo una vez y queda guardado para tus próximas ventas.</p>
                <Link href={`/vender/ubicacion?volver=/vender/ventas/${pedidoId}`} className="btn-primario w-full">
                  <MapPin className="h-5 w-5" /> Marcar mi punto de retiro
                </Link>
              </>
            ) : (
              <p className="text-[13px] text-carbon-500">Le pedimos al vendedor que marque dónde se retira. Te avisamos cuando lo haga.</p>
            ))}

          {/* 1 · Horario */}
          {paso === 1 &&
            (meToca && propuesta && propuesta.rol !== yo ? (
              <>
                <p className="text-[13px]">
                  {yo === 'comprador' ? 'El vendedor la tiene lista' : 'El comprador propone'}: <b>{String(propuesta.datos?.horario ?? '')}</b>
                </p>
                <button type="button" disabled={enviando} onClick={() => accion('chat_responder_horario', { p_mensaje: propuesta.id, p_acepta: true })} className="btn-primario w-full">
                  <Check className="h-5 w-5" /> Confirmar horario
                </button>
                <button type="button" disabled={enviando} onClick={() => accion('chat_responder_horario', { p_mensaje: propuesta.id, p_acepta: false })} className="w-full text-[13px] font-semibold text-violeta underline">
                  No me queda, que proponga otro
                </button>
              </>
            ) : yo === 'vendedor' && !propuesta ? (
              <>
                <p className="text-[13px] text-carbon-500">¿Cuándo está lista la prenda para que la retiren?</p>
                <div className="grid grid-cols-3 gap-1.5">
                  {HORARIOS_RAPIDOS.map((h) => (
                    <button key={h} type="button" disabled={enviando} onClick={() => accion('chat_proponer_horario', { p_pedido: pedidoId, p_texto: h })} className="btn-secundario h-auto min-h-[44px] px-2 py-2 text-[13px] leading-tight">
                      {h}
                    </button>
                  ))}
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (otro.trim()) accion('chat_proponer_horario', { p_pedido: pedidoId, p_texto: otro }).then((ok) => ok && setOtro(''));
                  }}
                  className="flex gap-2"
                >
                  <input value={otro} onChange={(e) => setOtro(e.target.value)} maxLength={120} className="campo h-10 min-w-0 flex-1 text-[14px]" placeholder="Otro: ej. el sábado de 9 a 12" />
                  <button className="btn-secundario h-10 shrink-0 px-3 text-[13px]" disabled={enviando || !otro.trim()}>
                    Proponer
                  </button>
                </form>
              </>
            ) : (
              <p className="text-[13px] text-carbon-500">
                {propuesta ? `Propusiste: ${String(propuesta.datos?.horario ?? '')}. Esperando que confirme.` : 'El vendedor va a decir cuándo está lista la prenda.'}
              </p>
            ))}

          {/* 2 · Paquete listo */}
          {paso === 2 &&
            (yo === 'vendedor' ? (
              <PaqueteListo pedidoId={pedidoId} conMoto={!enMano} yaCompartio={!!telVendedor} accion={accion} enviando={enviando} />
            ) : (
              <p className="text-[13px] text-carbon-500">El vendedor está preparando el paquete. Cuando lo deje listo, te avisamos para que {enMano ? 'acuerden el punto de encuentro' : `pidas el ${app}`}.</p>
            ))}

          {/* 3 · Pedir la moto o acordar el punto de encuentro */}
          {paso === 3 &&
            (enMano ? (
              <>
                <p className="text-[13px] text-carbon-500">Elijan un lugar público y cómodo para los dos: un shopping, una plaza o una estación de servicio.</p>
                <button type="button" onClick={abrirEncuentro} className="btn-primario w-full">
                  <MapPin className="h-5 w-5" /> Proponer punto de encuentro
                </button>
              </>
            ) : yo === 'comprador' ? (
              <>
                <div className="rounded-xl bg-lavanda px-3 py-2 text-[13px]">
                  <p className="mb-1 text-[11px] font-extrabold uppercase tracking-wide text-violeta">Datos para el {app}</p>
                  <DatoCopiable titulo="Retiro" valor={[ubic?.retiro?.direccion, ubic?.retiro?.barrio].filter(Boolean).join(', ') || null} />
                  <DatoCopiable titulo="Ref." valor={ubic?.retiro?.referencia ?? null} />
                  <DatoCopiable titulo="Contacto" valor={telVendedor ?? null} vacio="Pedile al vendedor que comparta su número" />
                  {ubic?.retiro?.lat != null && ubic.retiro.lng != null && (
                    <DatoCopiable titulo="Pin" valor={`${ubic.retiro.lat},${ubic.retiro.lng}`} />
                  )}
                </div>
                <a href={LINK_APP[metodo] ?? '#'} target="_blank" rel="noreferrer" className="btn w-full bg-lima text-tinta hover:bg-lima-600">
                  <Bike className="h-5 w-5" /> Abrir {app}
                </a>
                <p className="text-center text-[12px] text-carbon-500">El viaje lo pagás vos al motorista, aparte de la compra.</p>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    accion('chat_viaje_pedido', { p_pedido: pedidoId, p_link: link }).then((ok) => ok && setLink(''));
                  }}
                  className="flex gap-2"
                >
                  <input value={link} onChange={(e) => setLink(e.target.value)} maxLength={300} className="campo h-11 min-w-0 flex-1 text-[14px]" placeholder="Pegá el link del viaje o la chapa" />
                  <button className="btn-primario h-11 shrink-0 px-4 text-[13px]" disabled={enviando || !link.trim()}>
                    Avisar
                  </button>
                </form>
              </>
            ) : (
              <p className="text-[13px] text-carbon-500">El comprador está pidiendo el {app}. Cuando pegue el link o la chapa lo vas a ver acá.</p>
            ))}

          {/* 4 · Entregado al motorista o en mano */}
          {paso === 4 &&
            (yo === 'vendedor' ? (
              <button
                type="button"
                disabled={enviando}
                onClick={() => {
                  if (confirm(enMano ? '¿Ya se la entregaste al comprador?' : '¿Ya le diste el paquete al motorista?')) accion('chat_entregado_motorista', { p_pedido: pedidoId });
                }}
                className="btn-primario w-full"
              >
                <PackageCheck className="h-5 w-5" /> {enMano ? 'Ya lo entregué en mano' : 'Ya lo entregué al motorista'}
              </button>
            ) : (
              <p className="text-[13px] text-carbon-500">{enMano ? 'Cuando se encuentren, el vendedor marca la entrega.' : 'Esperando que el vendedor le dé el paquete al motorista.'}</p>
            ))}

          {/* 5 · Recibí mi prenda */}
          {paso === 5 &&
            (yo === 'comprador' ? (
              <>
                <button
                  type="button"
                  disabled={enviando}
                  onClick={() => {
                    if (confirm('¿Recibiste todo bien? Al confirmar se cierra la compra y se le paga al vendedor.')) accion('chat_recibi', { p_pedido: pedidoId });
                  }}
                  className="btn w-full bg-lima text-tinta hover:bg-lima-600"
                >
                  <Check className="h-5 w-5" /> Recibí mi prenda
                </button>
                {problema === null ? (
                  <button type="button" onClick={() => setProblema('')} className="w-full text-[13px] font-semibold text-violeta underline">
                    Hay un problema
                  </button>
                ) : (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      accion('responder_entrega', { p_pedido: pedidoId, p_respuesta: 'problema', p_nota: problema }).then((ok) => ok && setProblema(null));
                    }}
                    className="flex gap-2"
                  >
                    <input value={problema} onChange={(e) => setProblema(e.target.value)} maxLength={300} className="campo h-10 min-w-0 flex-1 text-[14px]" placeholder="Contanos qué pasó" />
                    <button className="btn-secundario h-10 shrink-0 px-3 text-[13px]" disabled={enviando || !problema.trim()}>
                      Avisar
                    </button>
                  </form>
                )}
              </>
            ) : (
              <p className="text-[13px] text-carbon-500">Esperando que el comprador confirme que la recibió. Ahí se libera tu plata.</p>
            ))}
        </div>
      )}
    </div>
  );
}

function PaqueteListo({
  pedidoId,
  conMoto,
  yaCompartio,
  accion,
  enviando,
}: {
  pedidoId: string;
  conMoto: boolean;
  yaCompartio: boolean;
  accion: (fn: string, args: Record<string, unknown>) => Promise<boolean>;
  enviando: boolean;
}) {
  const elegir = useRef<HTMLInputElement>(null);
  const [compartir, setCompartir] = useState(conMoto && !yaCompartio);
  const [numero, setNumero] = useState<string | null>(null);
  const [subiendo, setSubiendo] = useState(false);
  const [error, setError] = useState('');

  async function prepararNumero(si: boolean) {
    setCompartir(si);
    if (si && numero === null) {
      const { data } = await crearClienteNavegador().rpc('chat_mi_telefono', { p_pedido: pedidoId });
      setNumero(typeof data === 'string' ? data : '');
    }
  }

  async function subir(archivo: File) {
    setSubiendo(true);
    setError('');
    try {
      const supabase = crearClienteNavegador();
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) throw new Error('Iniciá sesión de nuevo');
      const blob = await comprimirImagen(archivo, 1280, 0.8);
      const ruta = `${u.user.id}/${pedidoId}/listo-${idAleatorio()}.jpg`;
      const { error: e } = await supabase.storage.from('entregas').upload(ruta, blob, { contentType: 'image/jpeg' });
      if (e) throw new Error('No se pudo subir la foto. Probá de nuevo.');
      if (compartir) {
        let n = numero;
        if (n === null) {
          const { data } = await supabase.rpc('chat_mi_telefono', { p_pedido: pedidoId });
          n = typeof data === 'string' ? data : '';
        }
        if (n?.trim()) await accion('chat_compartir_telefono', { p_pedido: pedidoId, p_numero: n });
      }
      await accion('chat_paquete_listo', { p_pedido: pedidoId, p_foto: ruta });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo subir la foto');
    } finally {
      setSubiendo(false);
      if (elegir.current) elegir.current.value = '';
    }
  }

  return (
    <>
      <p className="text-[13px] text-carbon-500">Cuando el paquete esté cerrado, sacale una foto: queda como prueba si después hay un reclamo.</p>
      {conMoto && !yaCompartio && (
        <label className="flex items-start gap-2 text-[13px]">
          <input type="checkbox" checked={compartir} onChange={(e) => prepararNumero(e.target.checked)} className="mt-0.5 h-4 w-4 accent-violeta" />
          <span>Compartir mi número con el comprador para el motorista (solo para este envío)</span>
        </label>
      )}
      {compartir && numero !== null && (
        <input value={numero} onChange={(e) => setNumero(e.target.value)} className="campo h-10 text-[14px]" placeholder="09xx xxx xxx" inputMode="tel" />
      )}
      <input ref={elegir} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => e.target.files?.[0] && subir(e.target.files[0])} />
      <button type="button" disabled={enviando || subiendo} onClick={() => elegir.current?.click()} className="btn-primario w-full">
        {subiendo ? <Loader2 className="h-5 w-5 animate-spin" /> : <Camera className="h-5 w-5" />} Paquete listo · subir foto
      </button>
      {error && <p className="text-[13px] text-error">{error}</p>}
    </>
  );
}

function DatoCopiable({ titulo, valor, vacio }: { titulo: string; valor: string | null; vacio?: string }) {
  const [copiado, setCopiado] = useState(false);
  return (
    <div className="flex items-center justify-between gap-2 border-b border-dashed border-violeta-100 py-1.5 last:border-0">
      <span className="min-w-0">
        <b>{titulo}:</b> {valor ?? <span className="text-carbon-500">{vacio ?? '—'}</span>}
      </span>
      {valor && (
        <button
          type="button"
          onClick={() => {
            navigator.clipboard?.writeText(valor).then(() => {
              setCopiado(true);
              setTimeout(() => setCopiado(false), 1500);
            });
          }}
          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-violeta-200 px-2 py-0.5 text-[11px] font-bold text-violeta"
        >
          {copiado ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />} {copiado ? 'Copiado' : 'Copiar'}
        </button>
      )}
    </div>
  );
}

