import Link from 'next/link';
import { requerirAdmin } from '@/lib/sesion';
import { fecha, fechaHora, gs } from '@/lib/format';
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
  const total = t.incidencias.length + t.entregas.length + t.cotizar.length + t.reembolsos.length + t.atrasados.length + t.sin_preparar.length + (t.pagos ? 1 : 0);

  return (
    <div className="space-y-4">
      <div className="tarjeta p-5 text-sm text-carbon-500">
        <h2 className="text-lg font-extrabold text-tinta">Tareas pendientes ({total})</h2>
        <p className="mt-1">Todo lo que espera una decisión de Pasamanos, en un solo lugar. Cuando lo resolvés, desaparece de acá.</p>
        {t.pagos > 0 && (
          <p className="mt-2">
            <Link href="/admin/pagos" className="font-bold text-violeta underline">{t.pagos} pago{t.pagos === 1 ? '' : 's'} por validar</Link>
          </p>
        )}
      </div>

      <Bloque titulo="Incidencias abiertas" n={t.incidencias.length} vacio="No hay incidencias abiertas.">
        {t.incidencias.map((i) => (
          <div key={i.id}>
            <p className="mb-1 text-xs text-carbon-500">
              Compra #{i.compra_numero} · {i.vendedor ?? 'sin vendedor'}{i.envio ? ` · guía ${i.envio}` : ''} · {fechaHora(i.creado_en)}
            </p>
            <Expediente admin inc={{ ...i, suspende_liquidacion: i.suspende, incidencia_eventos: i.eventos }} />
            <div className="mt-2"><AutorizarDevolucion pedidoId={i.pedido_id} /></div>
          </div>
        ))}
      </Bloque>

      <Bloque titulo="Entregas en revisión" n={t.entregas.length} vacio="Ninguna entrega espera a Pasamanos.">
        {t.entregas.map((e) => (
          <div key={e.pedido_id} className="rounded-2xl border border-violeta-100 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <p className="mr-auto font-bold">Compra #{e.compra_numero} · {e.vendedor}</p>
              <Etiqueta tono={e.estado === 'pendiente' ? 'violeta' : 'alerta'}>{ENTREGA[e.estado] ?? e.estado}</Etiqueta>
            </div>
            {e.motivo && <p className="mt-1 text-carbon-500">{e.motivo}</p>}
            <p className="mt-1 text-xs text-carbon-500">Informada {fechaHora(e.informada_en)}{e.escalada_en ? ` · escalada ${fechaHora(e.escalada_en)}` : ''}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Link href="/admin/entregas" className="chip">Ver evidencias</Link>
              <AutorizarDevolucion pedidoId={e.pedido_id} />
            </div>
          </div>
        ))}
      </Bloque>

      <Bloque titulo="Envíos a cotizar" n={t.cotizar.length} vacio="No hay paquetes de más de 5 kg esperando tarifa.">
        {t.cotizar.map((c) => (
          <div key={c.id} className="rounded-2xl border border-violeta-100 p-3">
            <p className="font-bold">
              {c.codigo} · compra #{c.compra_numero}{c.tipo === 'devolucion' ? ' · devolución' : ''}
            </p>
            <p className="text-carbon-500">
              Peso {c.peso_confirmado_kg ?? c.peso_estimado_kg ?? '—'} kg{c.peso_confirmado_kg ? ' (confirmado por la transportadora)' : ' (declarado)'} · tarifa actual {gs(c.tarifa_gs)} · {ESTADOS_ENVIO[c.estado]?.nombre}
            </p>
            <Cotizar envioId={c.id} />
          </div>
        ))}
      </Bloque>

      <Bloque titulo="Reembolsos por transferir" n={t.reembolsos.length} vacio="No hay reembolsos pendientes.">
        {t.reembolsos.map((r) => (
          <div key={r.id} className="rounded-2xl border border-violeta-100 p-3">
            <p className="font-bold">{gs(r.reembolso_gs)} a {r.comprador} · {r.telefono}</p>
            <p className="text-carbon-500">
              Devolución {r.codigo} de la compra #{r.compra_numero} · {r.motivo} · envío a cargo de {COSTO_A_CARGO[r.costo_a_cargo]?.toLowerCase() ?? r.costo_a_cargo}
            </p>
            <p className="text-xs text-carbon-500">{r.recibido ? `El vendedor recibió las prendas el ${fecha(r.recibido)}.` : 'El vendedor todavía no confirmó que las recibió.'}</p>
            <Reembolso envioId={r.id} />
          </div>
        ))}
      </Bloque>

      <Bloque titulo="Retiros atrasados" n={t.atrasados.length} vacio="La transportadora está al día con los retiros.">
        {t.atrasados.map((a) => (
          <p key={a.id}>
            <b>{a.codigo}</b> · compra #{a.compra_numero} · tenía retiro el {diaCorto(a.retiro_para)} · {ESTADOS_ENVIO[a.estado]?.nombre}
          </p>
        ))}
      </Bloque>

      <Bloque titulo="Paquetes sin preparar (más de 48 h)" n={t.sin_preparar.length} vacio="Ningún vendedor está demorado.">
        {t.sin_preparar.map((s) => (
          <p key={s.id}>
            <b>{s.codigo}</b> · compra #{s.compra_numero} · {s.tipo === 'devolucion' ? 'el comprador' : s.vendedor} no marcó el paquete listo desde el {fechaHora(s.desde)}
          </p>
        ))}
      </Bloque>
    </div>
  );
}
