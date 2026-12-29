import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { requerirAdmin } from '@/lib/sesion';
import { fecha, fechaHora, gs } from '@/lib/format';
import { ESTADOS_EN_CURSO } from '@/lib/catalogo';
import { ESTADOS_ENVIO, COSTO_A_CARGO, diaCorto, type Incidencia } from '@/lib/envios';
import { Expediente } from '@/components/envios/Expediente';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { AutorizarDevolucion, Cotizar, Reembolso } from './Formularios';

export const dynamic = 'force-dynamic';

type IncTarea = Omit<Incidencia, 'incidencia_eventos' | 'suspende_liquidacion'> & {
  suspende: boolean;
  compra_numero: number;
  vendedor: string | null;
  envio: string | null;
  eventos: Incidencia['incidencia_eventos'];
  pedido_id: string;
};
type Tareas = {
  incidencias: IncTarea[];
  entregas: { pedido_id: string; estado: string; motivo: string | null; informada_en: string | null; escalada_en: string | null; compra_numero: number; vendedor: string }[];
  cotizar: { id: string; codigo: string; tipo: string; peso_estimado_kg: number | null; peso_confirmado_kg: number | null; tarifa_gs: number; compra_numero: number; estado: string }[];
  reembolsos: { id: string; codigo: string; reembolso_gs: number; recibido: string | null; estado: string; compra_numero: number; comprador: string; telefono: string; costo_a_cargo: string; motivo: string }[];
  atrasados: { id: string; codigo: string; estado: string; retiro_para: string; compra_numero: number }[];
  sin_preparar: { id: string; codigo: string; tipo: string; desde: string; compra_numero: number; vendedor: string }[];
  pagos: number;
};

const ENTREGA: Record<string, string> = { escalada: 'Escalada a Pasamanos', reclamo: 'Reclamo del comprador', pendiente: 'Comprador revisando' };

/** El paquete en el panel de envíos: ahí se marca el retiro, se reprograma y se le escribe a cada parte. */
const irAlEnvio = (codigo: string) => `/transportadora?q=${encodeURIComponent(codigo)}`;

/** El pedido, en la lista donde está según su estado. */
function irAlPedido(id: string, estado?: string) {
  if (estado && ESTADOS_EN_CURSO.includes(estado)) return `/logistica?paso=curso#p-${id}`;
  if (estado === 'entregado') return `/logistica?paso=entregados#p-${id}`;
  return `/admin/pedidos?ver=todos#p-${id}`;
}

/** Datos de la tarea: al tocarlos se abre la tarea en su pantalla. */
function Abrir({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="group -m-1 flex items-center gap-2 rounded-xl p-2 transition hover:bg-lavanda focus-visible:bg-lavanda">
      <span className="min-w-0 flex-1">{children}</span>
      <span className="flex shrink-0 items-center text-xs font-bold text-violeta">
        Abrir <ChevronRight className="h-4 w-4 transition group-hover:translate-x-0.5" />
      </span>
    </Link>
  );
}

function Bloque({ titulo, n, children, vacio }: { titulo: string; n: number; children: React.ReactNode; vacio: string }) {
  return (
    <section className="tarjeta p-4 text-sm">
      <h2 className="mb-2 flex items-center gap-2 font-extrabold text-tinta">
        {titulo} <span className={`rounded-full px-2 text-xs ${n ? 'bg-alerta text-white' : 'bg-lavanda text-carbon-500'}`}>{n}</span>
      </h2>
      {n ? <div className="space-y-3">{children}</div> : <p className="text-carbon-500">{vacio}</p>}
    </section>
  );
}

export default async function TareasAdmin() {
  const { supabase } = await requerirAdmin();
  const { data, error } = await supabase.rpc('tareas_admin');
  if (error || !data)
    return <div className="tarjeta p-5 text-sm text-carbon-500">La bandeja de tareas necesita la migración 0040 en Supabase.</div>;
  const t = data as Tareas;
  // En qué estado está cada pedido, para abrirlo en la lista correcta
  const ids = [...new Set([...t.incidencias, ...t.entregas].map((x) => x.pedido_id))];
  const { data: peds } = ids.length ? await supabase.from('pedidos').select('id, estado').in('id', ids) : { data: [] };
  const estadoDe = new Map(((peds ?? []) as { id: string; estado: string }[]).map((p) => [p.id, p.estado]));
  const total = t.incidencias.length + t.entregas.length + t.cotizar.length + t.reembolsos.length + t.atrasados.length + t.sin_preparar.length + (t.pagos ? 1 : 0);

  return (
    <div className="space-y-4">
      <div className="tarjeta p-5 text-sm text-carbon-500">
        <h2 className="text-lg font-extrabold text-tinta">Tareas pendientes ({total})</h2>
        <p className="mt-1">Todo lo que espera una decisión de Pasamanos, en un solo lugar. Tocá una tarea para abrirla; cuando la resolvés, desaparece de acá.</p>
        {t.pagos > 0 && (
          <p className="mt-2">
            <Link href="/admin/pagos" className="font-bold text-violeta underline">{t.pagos} pago{t.pagos === 1 ? '' : 's'} por validar</Link>
          </p>
        )}
      </div>

      <Bloque titulo="Incidencias abiertas" n={t.incidencias.length} vacio="No hay incidencias abiertas.">
        {t.incidencias.map((i) => (
          <div key={i.id}>
            <div className="mb-2">
              <Abrir href={i.envio ? irAlEnvio(i.envio) : irAlPedido(i.pedido_id, estadoDe.get(i.pedido_id))}>
                <span className="text-xs text-carbon-500">
                  Compra #{i.compra_numero} · {i.vendedor ?? 'sin vendedor'}{i.envio ? ` · guía ${i.envio}` : ''} · {fechaHora(i.creado_en)}
                </span>
              </Abrir>
            </div>
            <Expediente admin inc={{ ...i, suspende_liquidacion: i.suspende, incidencia_eventos: i.eventos }} />
            <div className="mt-2"><AutorizarDevolucion pedidoId={i.pedido_id} /></div>
          </div>
        ))}
      </Bloque>

      <Bloque titulo="Entregas en revisión" n={t.entregas.length} vacio="Ninguna entrega espera a Pasamanos.">
        {t.entregas.map((e) => (
          <div key={e.pedido_id} className="rounded-2xl border border-violeta-100 p-3">
            <Abrir href={ESTADOS_EN_CURSO.includes(estadoDe.get(e.pedido_id) ?? '') ? `/admin/entregas#p-${e.pedido_id}` : irAlPedido(e.pedido_id, estadoDe.get(e.pedido_id))}>
              <span className="flex flex-wrap items-center gap-2">
                <span className="mr-auto font-bold">Compra #{e.compra_numero} · {e.vendedor}</span>
                <Etiqueta tono={e.estado === 'pendiente' ? 'violeta' : 'alerta'}>{ENTREGA[e.estado] ?? e.estado}</Etiqueta>
              </span>
              {e.motivo && <span className="mt-1 block text-carbon-500">{e.motivo}</span>}
              <span className="mt-1 block text-xs text-carbon-500">Informada {fechaHora(e.informada_en)}{e.escalada_en ? ` · escalada ${fechaHora(e.escalada_en)}` : ''}</span>
            </Abrir>
            <div className="mt-2"><AutorizarDevolucion pedidoId={e.pedido_id} /></div>
          </div>
        ))}
      </Bloque>

      <Bloque titulo="Envíos a cotizar" n={t.cotizar.length} vacio="No hay paquetes de más de 5 kg esperando tarifa.">
        {t.cotizar.map((c) => (
          <div key={c.id} className="rounded-2xl border border-violeta-100 p-3">
            <Abrir href={irAlEnvio(c.codigo)}>
              <span className="block font-bold">
                {c.codigo} · compra #{c.compra_numero}{c.tipo === 'devolucion' ? ' · devolución' : ''}
              </span>
              <span className="block text-carbon-500">
                Peso {c.peso_confirmado_kg ?? c.peso_estimado_kg ?? '—'} kg{c.peso_confirmado_kg ? ' (confirmado por la transportadora)' : ' (declarado)'} · tarifa actual {gs(c.tarifa_gs)} · {ESTADOS_ENVIO[c.estado]?.nombre}
              </span>
            </Abrir>
            <Cotizar envioId={c.id} />
          </div>
        ))}
      </Bloque>

      <Bloque titulo="Reembolsos por transferir" n={t.reembolsos.length} vacio="No hay reembolsos pendientes.">
        {t.reembolsos.map((r) => (
          <div key={r.id} className="rounded-2xl border border-violeta-100 p-3">
            <Abrir href={irAlEnvio(r.codigo)}>
              <span className="block font-bold">{gs(r.reembolso_gs)} a {r.comprador} · {r.telefono}</span>
              <span className="block text-carbon-500">
                Devolución {r.codigo} de la compra #{r.compra_numero} · {r.motivo} · envío a cargo de {COSTO_A_CARGO[r.costo_a_cargo]?.toLowerCase() ?? r.costo_a_cargo}
              </span>
              <span className="block text-xs text-carbon-500">{r.recibido ? `El vendedor recibió las prendas el ${fecha(r.recibido)}.` : 'El vendedor todavía no confirmó que las recibió.'}</span>
            </Abrir>
            <Reembolso envioId={r.id} />
          </div>
        ))}
      </Bloque>

      <Bloque titulo="Retiros atrasados" n={t.atrasados.length} vacio="La transportadora está al día con los retiros.">
        {t.atrasados.map((a) => (
          <Abrir key={a.id} href={irAlEnvio(a.codigo)}>
            <b>{a.codigo}</b> · compra #{a.compra_numero} · tenía retiro el {diaCorto(a.retiro_para)} · {ESTADOS_ENVIO[a.estado]?.nombre}
          </Abrir>
        ))}
      </Bloque>

      <Bloque titulo="Paquetes sin preparar (más de 48 h)" n={t.sin_preparar.length} vacio="Ningún vendedor está demorado.">
        {t.sin_preparar.map((s) => (
          <Abrir key={s.id} href={irAlEnvio(s.codigo)}>
            <b>{s.codigo}</b> · compra #{s.compra_numero} · {s.tipo === 'devolucion' ? 'el comprador' : s.vendedor} no marcó el paquete listo desde el {fechaHora(s.desde)}
          </Abrir>
        ))}
      </Bloque>
    </div>
  );
}
