'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { AlertTriangle, ChevronDown, FileDown, KeyRound, Loader2, MapPin, MessageCircle, Package, Paperclip, Store, Truck, User, X } from 'lucide-react';
import { crearClienteNavegador } from '@/lib/supabase/client';
import { comprimirImagen, idAleatorio } from '@/lib/imagen';
import { fechaHora, gs } from '@/lib/format';
import { linkWhatsapp } from '@/lib/whatsapp';
import { ESTADOS_ENVIO, INCIDENCIAS, RECORRIDO, diaCorto, linkMapa, nombreEstadoEnvio, puede, puedeEstado, siguientes, type EnvioPanel } from '@/lib/envios';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { actualizarEstado, confirmarPaquete, entregarConCodigo, guardarGuia } from './actions';
import { reprogramarEnvio } from '@/app/incidencias/actions';
import { ReportarIncidencia } from '@/components/envios/ReportarIncidencia';
import { TIPOS_INCIDENCIA } from '@/lib/envios';

const CERRADOS = ['preparando', 'entregado', 'devuelto', 'cancelado'];

function Linea({ t, v }: { t: string; v?: React.ReactNode }) {
  if (v === null || v === undefined || v === '') return null;
  return (
    <p className="leading-snug">
      <span className="text-carbon-500">{t}: </span>
      <span className="font-semibold text-carbon">{v}</span>
    </p>
  );
}

export function TarjetaEnvio({
  envio: e,
  subrol,
  usuarioId,
  firmados,
  atrasado,
  sitio,
}: {
  envio: EnvioPanel;
  subrol: string;
  usuarioId: string;
  firmados: Record<string, string>;
  atrasado: boolean;
  sitio: string;
}) {
  const router = useRouter();
  const [pendiente, start] = useTransition();
  const [error, setError] = useState('');
  const [nota, setNota] = useState('');
  const [archivos, setArchivos] = useState<File[]>([]);
  const [otro, setOtro] = useState('');
  const [codigo, setCodigo] = useState('');
  const [guia, setGuia] = useState(e.guia ?? '');
  const [peso, setPeso] = useState(e.paquete.peso_confirmado_kg?.toString() ?? '');
  const [medidas, setMedidas] = useState(e.paquete.dimensiones_confirmadas ?? '');
  const [historial, setHistorial] = useState(false);
  const [fecha, setFecha] = useState('');
  const dev = e.tipo === 'devolucion';
  const est = ESTADOS_ENVIO[e.estado];
  const abierto = !CERRADOS.includes(e.estado);
  // Después de una incidencia se sigue desde el último paso normal (y una entrega fallida se puede reintentar)
  const ultimoNormal = [...e.eventos].reverse().find((ev) => ev.tipo === 'estado' && ev.estado && (RECORRIDO as readonly string[]).includes(ev.estado))?.estado ?? 'solicitud_recibida';
  const base = ESTADOS_ENVIO[e.estado]?.incidencia ? ultimoNormal : e.estado;
  const proximos = [...(e.estado === 'entrega_fallida' || e.estado === 'retrasado' ? [base] : []), ...siguientes(base, e.modalidad)]
    .filter((s, i, a) => s !== 'solicitud_recibida' && a.indexOf(s) === i)
    .filter((s) => puedeEstado(subrol, s));
  const principal = proximos[0];
  const otrosEstados = [...proximos.slice(1), ...INCIDENCIAS.filter((s) => s !== e.estado && puedeEstado(subrol, s))];
  const r = e.remitente;
  const d = e.destinatario;

  function correr(fn: () => Promise<{ error?: string }>, ok?: () => void) {
    setError('');
    start(async () => {
      const res = await fn();
      if (res.error) setError(res.error);
      else ok?.();
      router.refresh();
    });
  }

  async function subir(): Promise<string[]> {
    const supabase = crearClienteNavegador();
    const paths: string[] = [];
    for (const a of archivos) {
      const pdf = a.type === 'application/pdf';
      const blob = pdf ? a : await comprimirImagen(a, 1800, 0.85);
      const path = `${usuarioId}/envio-${e.codigo}/${idAleatorio()}.${pdf ? 'pdf' : 'jpg'}`;
      const { error: err } = await supabase.storage.from('entregas').upload(path, blob, { contentType: pdf ? 'application/pdf' : 'image/jpeg' });
      if (err) throw new Error('No pudimos subir un archivo: ' + err.message);
      paths.push(path);
    }
    return paths;
  }

  function marcar(estado: string) {
    if (!estado) return;
    if (estado === 'entregado' && !archivos.length) {
      setError('Para marcar entregado subí una foto o firma de la entrega, o usá el código del comprador.');
      return;
    }
    if (ESTADOS_ENVIO[estado]?.incidencia && !nota.trim()) {
      setError('Contá en la nota qué pasó.');
      return;
    }
    setError('');
    start(async () => {
      try {
        const paths = await subir();
        const res = await actualizarEstado(e.id, estado, nota, paths);
        if (res.error) throw new Error(res.error);
        setNota('');
        setArchivos([]);
        setOtro('');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'No se pudo guardar');
      }
      router.refresh();
    });
  }

  const waRemitente = linkWhatsapp(r.telefono, `Hola! Te escribo de la transportadora por el paquete ${e.codigo} de Pasamanos.`);
  const waDestino = linkWhatsapp(d.telefono, `Hola! Te escribo de la transportadora por tu paquete ${e.codigo} de Pasamanos.`);
  const mapaRemitente = r.lat != null && r.lng != null ? linkMapa(Number(r.lat), Number(r.lng)) : r.mapa;

  return (
    <article className={`tarjeta p-4 text-sm ${atrasado ? 'ring-2 ring-error/40' : ''}`}>
      <header className="flex flex-wrap items-center gap-2">
        <p className="font-mono text-lg font-extrabold tracking-wide text-violeta">{e.codigo}</p>
        <Etiqueta tono={est?.tono}>{est?.nombre ?? e.estado}</Etiqueta>
        <Etiqueta tono="gris">{e.modalidad === 'sucursal' ? 'Retiro en sucursal' : 'A domicilio'}</Etiqueta>
        {dev && <Etiqueta tono="alerta">Devolución: retirar en casa del comprador y llevar al vendedor</Etiqueta>}
        {e.paquete.a_cotizar && <Etiqueta tono="alerta">A cotizar (más de 5 kg)</Etiqueta>}
        {atrasado && <Etiqueta tono="error">Retiro atrasado</Etiqueta>}
        <span className="ml-auto text-[12px] text-carbon-500">
          Pedido #{e.pedido_numero}
          {e.retiro_para && <> · Retiro <b className="text-carbon">{diaCorto(e.retiro_para)}</b></>}
          {e.guia && <> · Guía <b className="text-carbon">{e.guia}</b></>}
        </span>
      </header>

      {(e.incidencias ?? []).length > 0 && (
        <ul className="mt-2 space-y-1">
          {e.incidencias!.map((i) => (
            <li key={i.id} className="flex items-start gap-1 rounded-xl bg-alerta-bg px-3 py-1.5 text-alerta">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span><b>Incidencia #{i.numero} · {TIPOS_INCIDENCIA[i.tipo]?.nombre ?? i.tipo}</b> · {i.descripcion}</span>
            </li>
          ))}
        </ul>
      )}

      {e.estado === 'preparando' ? (
        <p className="mt-2 text-carbon-500">
          El vendedor de {r.ciudad} ({r.departamento}) está armando el paquete para {d.ciudad}. <b>No retirar todavía:</b> la solicitud llega sola cuando lo marque como listo.
        </p>
      ) : (
        <div className="mt-3 grid gap-3 md:grid-cols-3">
          <section className="rounded-2xl bg-fondo p-3">
            <p className="mb-1 flex items-center gap-1 font-extrabold text-violeta"><Store className="h-4 w-4" /> Retirar en (remitente{dev ? ': comprador' : ''})</p>
            <Linea t="Nombre" v={r.nombre} />
            <Linea t="Teléfono" v={r.telefono} />
            <Linea t="Dirección" v={[r.direccion, r.numero].filter(Boolean).join(' ')} />
            <Linea t="Barrio" v={r.barrio} />
            <Linea t="Ciudad" v={[r.ciudad, r.departamento].filter(Boolean).join(', ')} />
            <Linea t="Referencia" v={r.referencia} />
            <Linea t="Horarios" v={r.horarios} />
            <Linea t="Instrucciones" v={r.instrucciones} />
            <Linea t="Agencia de despacho" v={r.agencia} />
            <div className="mt-2 flex flex-wrap gap-2">
              {mapaRemitente && <a href={mapaRemitente} target="_blank" rel="noreferrer" className="chip"><MapPin className="mr-1 h-4 w-4" /> Mapa</a>}
              {waRemitente && <a href={waRemitente} target="_blank" rel="noreferrer" className="chip"><MessageCircle className="mr-1 h-4 w-4" /> WhatsApp</a>}
            </div>
          </section>

          <section className="rounded-2xl bg-fondo p-3">
            <p className="mb-1 flex items-center gap-1 font-extrabold text-violeta"><User className="h-4 w-4" /> Entregar a (destinatario{dev ? ': vendedor' : ''})</p>
            <Linea t="Nombre" v={d.nombre} />
            <Linea t="Cédula" v={d.ci} />
            <Linea t="Teléfono" v={d.telefono} />
            {e.modalidad === 'sucursal' && !dev ? (
              <>
                <Linea t="Sucursal de destino" v={d.sucursal} />
                <Linea t="Dirección sucursal" v={d.sucursal_direccion} />
              </>
            ) : (
              <>
                <Linea t="Dirección" v={[d.direccion, (d as { numero?: string | null }).numero].filter(Boolean).join(' ')} />
                <Linea t="Barrio" v={d.barrio} />
                <Linea t="Referencia" v={d.referencia} />
              </>
            )}
            <Linea t="Ciudad" v={[d.ciudad, d.departamento].filter(Boolean).join(', ')} />
            <Linea t="Horarios" v={d.horarios} />
            <div className="mt-2 flex flex-wrap gap-2">
              {d.mapa && <a href={d.mapa} target="_blank" rel="noreferrer" className="chip"><MapPin className="mr-1 h-4 w-4" /> Mapa</a>}
              {waDestino && <a href={waDestino} target="_blank" rel="noreferrer" className="chip"><MessageCircle className="mr-1 h-4 w-4" /> WhatsApp</a>}
            </div>
          </section>

          <section className="rounded-2xl bg-fondo p-3">
            <p className="mb-1 flex items-center gap-1 font-extrabold text-violeta"><Package className="h-4 w-4" /> Paquete</p>
            <Linea t="Bultos" v={e.paquete.cantidad_paquetes} />
            <Linea t="Prendas" v={`${e.paquete.cantidad_prendas} · ${e.paquete.categoria}`} />
            <Linea t="Peso" v={`${e.paquete.peso_estimado_kg ?? '—'} kg estimado${e.paquete.peso_confirmado_kg != null ? ` · ${e.paquete.peso_confirmado_kg} kg confirmado` : ''}`} />
            <Linea t="Medidas" v={[e.paquete.dimensiones_estimadas, e.paquete.dimensiones_confirmadas && `confirmadas ${e.paquete.dimensiones_confirmadas}`].filter(Boolean).join(' · ')} />
            <Linea t="Valor declarado" v={gs(e.paquete.valor_declarado_gs)} />
            <Linea t="Tarifa" v={e.paquete.a_cotizar ? 'a cotizar' : gs(e.paquete.tarifa_gs)} />
            <Linea t="Observaciones" v={e.paquete.observaciones} />
            {e.paquete.fotos.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-2">
                {e.paquete.fotos.map((f) =>
                  firmados[f] ? (
                    <a key={f} href={firmados[f]} target="_blank" rel="noreferrer">
                      <img src={firmados[f]} alt="Embalaje" className="h-14 w-14 rounded-xl object-cover" />
                    </a>
                  ) : null,
                )}
              </div>
            )}
            <a href={`/api/etiqueta/${e.codigo}`} target="_blank" rel="noreferrer" className="chip mt-2"><FileDown className="mr-1 h-4 w-4" /> Etiqueta PDF</a>
          </section>
        </div>
      )}

      {abierto && (
        <div className="mt-3 space-y-3 rounded-2xl border-2 border-violeta/15 p-3">
          <div className="flex flex-wrap items-end gap-2">
            {principal && (
              <button type="button" disabled={pendiente} onClick={() => marcar(principal)} className="btn-primario h-11 px-4">
                {pendiente ? <Loader2 className="h-4 w-4 animate-spin" /> : <Truck className="h-4 w-4" />} Marcar: {nombreEstadoEnvio(principal)}
              </button>
            )}
            {otrosEstados.length > 0 && (
              <div className="flex gap-2">
                <select value={otro} onChange={(x) => setOtro(x.target.value)} className="campo h-11" aria-label="Otro estado">
                  <option value="">Otro estado o incidencia…</option>
                  {otrosEstados.map((s) => (
                    <option key={s} value={s}>{nombreEstadoEnvio(s)}</option>
                  ))}
                </select>
                <button type="button" disabled={!otro || pendiente} onClick={() => marcar(otro)} className="btn-secundario h-11 px-4">Guardar</button>
              </div>
            )}
          </div>
          <div className="grid gap-2 md:grid-cols-2">
            <textarea value={nota} onChange={(x) => setNota(x.target.value)} rows={2} maxLength={500} className="campo" placeholder="Nota (obligatoria en incidencias): qué pasó, quién recibió…" />
            <div>
              <label className="chip cursor-pointer">
                <Paperclip className="mr-1 h-4 w-4" /> Foto / firma / comprobante
                <input type="file" accept="image/*,application/pdf" multiple className="hidden" onChange={(x) => setArchivos([...archivos, ...Array.from(x.target.files ?? [])].slice(0, 5))} />
              </label>
              <div className="mt-1 flex flex-wrap gap-1">
                {archivos.map((a, i) => (
                  <span key={i} className="chip text-[12px]">
                    {a.name.slice(0, 18)}
                    <button type="button" onClick={() => setArchivos(archivos.filter((_, j) => j !== i))} aria-label="Quitar"><X className="ml-1 h-3 w-3" /></button>
                  </span>
                ))}
              </div>
              <p className="mt-1 text-[12px] text-carbon-500">Retirar el paquete no es entregarlo: para &quot;Entregado&quot; hace falta foto/firma o el código del comprador.</p>
            </div>
          </div>

          {puedeEstado(subrol, 'entregado') && (
            <div className="flex flex-wrap items-center gap-2">
              <KeyRound className="h-4 w-4 text-violeta" />
              <input value={codigo} onChange={(x) => setCodigo(x.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" placeholder="Código de 6 dígitos" className="campo h-10 w-44 font-mono tracking-widest" />
              <button type="button" disabled={codigo.length !== 6 || pendiente} onClick={() => correr(() => entregarConCodigo(e.id, codigo), () => setCodigo(''))} className="btn-secundario h-10 px-4">
                Entregar con código
              </button>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            {puede(subrol, 'guia') && (
              <>
                <input value={guia} onChange={(x) => setGuia(x.target.value)} placeholder="Guía de la transportadora" className="campo h-10 w-48" maxLength={40} />
                <button type="button" disabled={pendiente || guia === (e.guia ?? '')} onClick={() => correr(() => guardarGuia(e.id, guia))} className="btn-secundario h-10 px-3">Guardar guía</button>
              </>
            )}
            {puede(subrol, 'paquete') && (
              <>
                <input value={peso} onChange={(x) => setPeso(x.target.value.replace(',', '.'))} inputMode="decimal" placeholder="Peso real (kg)" className="campo h-10 w-32" />
                <input value={medidas} onChange={(x) => setMedidas(x.target.value)} placeholder="Medidas (cm)" className="campo h-10 w-36" maxLength={40} />
                <button
                  type="button"
                  disabled={pendiente || !peso}
                  onClick={() => correr(() => confirmarPaquete(e.id, Number(peso) || null, medidas, null))}
                  className="btn-secundario h-10 px-3"
                >
                  Confirmar peso
                </button>
              </>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 border-t border-violeta/10 pt-3">
            {e.pedido_id && <ReportarIncidencia pedidoId={e.pedido_id} />}
            {puedeEstado(subrol, 'retiro_programado') && (
              <span className="flex items-center gap-2">
                <input type="date" value={fecha} onChange={(x) => setFecha(x.target.value)} className="campo h-10 w-44" aria-label="Nueva fecha" />
                <button type="button" disabled={!fecha || pendiente} onClick={() => correr(() => reprogramarEnvio(e.id, fecha, nota), () => setFecha(''))} className="btn-secundario h-10 px-3">
                  Reprogramar
                </button>
              </span>
            )}
          </div>
          {error && <p className="flex items-center gap-1 text-error"><AlertTriangle className="h-4 w-4" /> {error}</p>}
        </div>
      )}

      <button type="button" onClick={() => setHistorial(!historial)} className="mt-3 flex items-center gap-1 text-[12px] font-bold text-violeta">
        <ChevronDown className={`h-4 w-4 transition ${historial ? 'rotate-180' : ''}`} /> Historial ({e.eventos.length})
      </button>
      {historial && (
        <ol className="mt-2 space-y-1 border-l-2 border-violeta/15 pl-3 text-[12px]">
          {e.eventos.map((ev, i) => (
            <li key={i}>
              <b>{fechaHora(ev.creado_en)}</b> · {ev.tipo === 'estado' ? nombreEstadoEnvio(ev.estado) : ev.tipo === 'guia' ? 'Guía' : ev.tipo === 'paquete' ? 'Paquete' : ev.tipo}
              <span className="text-carbon-500"> · {ev.actor_rol.replace('transportadora:', 'Transportadora · ')}{ev.origen === 'csv' ? ' (importado)' : ''}</span>
              {ev.nota && <span className="block text-carbon-500">{ev.nota}</span>}
              {ev.evidencia?.map((f) =>
                firmados[f] ? (
                  <a key={f} href={firmados[f]} target="_blank" rel="noreferrer" className="mr-2 font-bold text-violeta underline">evidencia</a>
                ) : null,
              )}
            </li>
          ))}
        </ol>
      )}
      <p className="sr-only">{sitio}</p>
    </article>
  );
}
