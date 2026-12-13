import Link from 'next/link';
import { ShieldCheck } from 'lucide-react';
import { requerirAdmin } from '@/lib/sesion';
import { fechaHora, gs } from '@/lib/format';
import {
  DECISION_PAGO, ESTADOS_ENVIO_LOTE, ESTADOS_RECLAMO, PAGOS_PROVEEDOR, TIPOS_DIFERENCIA, TIPOS_RECLAMO_LOTE,
  type DiferenciaLote, type ReclamoLoteAdmin,
} from '@/lib/lotes';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { Kpi } from '@/components/ui/Kpi';
import { Vacio } from '@/components/ui/Vacio';
import { BotonAccion } from '../../Boton';
import { resolverDiferenciaLote } from '../actions';
import { Resolver } from './Resolver';

export const dynamic = 'force-dynamic';

const QUIEN: Record<string, string> = { comprador: 'Comprador', proveedor: 'Proveedor', transportadora: 'Transportadora', admin: 'Admin', logistica: 'Logística', sistema: 'Sistema' };

export default async function ReclamosLotes({ searchParams }: { searchParams: { ver?: string } }) {
  const { supabase } = await requerirAdmin();
  const { data } = await supabase.rpc('reclamos_lotes_admin');
  const reclamos = ((data?.reclamos ?? []) as ReclamoLoteAdmin[]);
  const diferencias = ((data?.diferencias ?? []) as DiferenciaLote[]);
  const abiertos = reclamos.filter((r) => ['abierta', 'en_gestion'].includes(r.estado));
  const difAbiertas = diferencias.filter((d) => d.estado === 'abierta');
  const ver = searchParams.ver === 'cerrados' ? 'cerrados' : searchParams.ver === 'diferencias' ? 'diferencias' : 'abiertos';
  const lista = ver === 'cerrados' ? reclamos.filter((r) => !abiertos.includes(r)) : abiertos;

  // Fotos que adjuntaron comprador o proveedor
  const rutas = Array.from(new Set(reclamos.flatMap((r) => r.eventos.flatMap((e) => e.evidencias ?? []))));
  const urls = new Map<string, string>();
  if (rutas.length) {
    const { data: firmadas } = await supabase.storage.from('envios').createSignedUrls(rutas, 1800);
    (firmadas ?? []).forEach((f) => f.signedUrl && f.path && urls.set(f.path, f.signedUrl));
  }
  const retenido = abiertos.reduce((a, r) => a + (r.pedido.pago_proveedor === 'retenido' ? Number(r.pedido.monto_proveedor_gs) : 0), 0);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi titulo="Reclamos abiertos" valor={String(abiertos.length)} />
        <Kpi titulo="Pago retenido" valor={gs(retenido)} nota="hasta resolver" />
        <Kpi titulo="Diferencias abiertas" valor={String(difAbiertas.length)} nota="faltantes y peso" />
        <Kpi titulo="Resueltos (60 días)" valor={String(reclamos.length - abiertos.length)} />
      </div>

      <div className="flex flex-wrap gap-2">
        <Link href="?" className={`chip ${ver === 'abiertos' ? 'chip-activo' : ''}`}>Reclamos abiertos ({abiertos.length})</Link>
        <Link href="?ver=diferencias" className={`chip ${ver === 'diferencias' ? 'chip-activo' : ''}`}>Diferencias de inventario y peso ({difAbiertas.length})</Link>
        <Link href="?ver=cerrados" className={`chip ${ver === 'cerrados' ? 'chip-activo' : ''}`}>Resueltos</Link>
      </div>

      {ver !== 'diferencias' && (lista.length ? lista.map((r) => {
        const est = ESTADOS_RECLAMO[r.estado] ?? { nombre: r.estado, tono: 'gris' as const };
        return (
          <article key={r.id} className="tarjeta space-y-3 p-4 text-sm">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-lg font-extrabold text-violeta">Reclamo #{r.numero} · {TIPOS_RECLAMO_LOTE[r.tipo] ?? r.tipo}</p>
                <p className="text-carbon-500">
                  Lote #{r.lote.numero} {r.lote.nombre} · pedido #{r.pedido.numero} ({r.pedido.unidades} u.){r.envio ? ` · envío ${r.envio.codigo}` : ''} · {fechaHora(r.creado_en)}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {r.envio && <Etiqueta tono={ESTADOS_ENVIO_LOTE[r.envio.estado].tono}>{ESTADOS_ENVIO_LOTE[r.envio.estado].nombre}</Etiqueta>}
                <Etiqueta tono={est.tono}>{est.nombre}</Etiqueta>
              </div>
            </div>

            <div className="grid gap-3 md:grid-cols-3">
              <div className="rounded-2xl border border-carbon/10 p-3">
                <p className="font-bold">Comprador</p>
                <p>{r.pedido.comprador ?? '—'} · {r.pedido.ciudad ?? ''}</p>
                {r.pedido.telefono && <a className="font-bold text-violeta underline" href={`https://wa.me/595${r.pedido.telefono.replace(/\D/g, '').replace(/^0/, '')}`} target="_blank" rel="noreferrer">WhatsApp {r.pedido.telefono}</a>}
                <p className="mt-1 text-carbon-500">Pagó {gs(r.pedido.total_gs ?? r.pedido.precio_gs)}</p>
              </div>
              <div className="rounded-2xl border border-carbon/10 p-3">
                <p className="font-bold">Proveedor</p>
                <p>{r.lote.proveedor}{r.lote.proveedor_tel ? ` · ${r.lote.proveedor_tel}` : ''}</p>
                <p className="mt-1">Cobra {gs(r.pedido.monto_proveedor_gs)}{Number(r.pedido.monto_proveedor_gs) !== Number(r.pedido.neto_gs) ? ` (de ${gs(r.pedido.neto_gs)})` : ''}</p>
                <Etiqueta tono={PAGOS_PROVEEDOR[r.pedido.pago_proveedor].tono}>{PAGOS_PROVEEDOR[r.pedido.pago_proveedor].nombre}</Etiqueta>
              </div>
              <div className="rounded-2xl border border-carbon/10 p-3">
                <p className="font-bold">Qué incluía</p>
                <ul className="max-h-28 overflow-y-auto text-[13px]">{r.lineas.map((l, i) => <li key={i}>{l.cantidad} × {l.descripcion}</li>)}</ul>
              </div>
            </div>

            <ol className="space-y-2 border-l-2 border-lavanda pl-3">
              {r.eventos.map((e, i) => (
                <li key={i}>
                  <p><b>{QUIEN[e.actor_rol] ?? e.actor_rol}</b> · <span className="text-carbon-500">{fechaHora(e.creado_en)}</span></p>
                  <p>{e.texto}</p>
                  {!!e.evidencias?.length && (
                    <div className="mt-1 flex flex-wrap gap-2">
                      {e.evidencias.map((ev) => urls.get(ev) ? (
                        <a key={ev} href={urls.get(ev)} target="_blank" rel="noreferrer"><img src={urls.get(ev)} alt="" className="h-20 w-20 rounded-xl object-cover" /></a>
                      ) : null)}
                    </div>
                  )}
                </li>
              ))}
            </ol>

            {['abierta', 'en_gestion'].includes(r.estado) ? (
              <Resolver id={r.id} montoProveedor={Number(r.pedido.neto_gs)} totalComprador={Number(r.pedido.total_gs ?? r.pedido.precio_gs)}
                sugerido={['faltante', 'faltante_proveedor'].includes(r.tipo) ? Number(r.monto_afectado_gs ?? 0) : 0}
                puedeCancelar={r.pedido.estado === 'pagado'} />
            ) : (
              <div className="rounded-2xl bg-fondo p-3">
                <p><b>{est.nombre}</b>{r.resuelto_en ? ` el ${fechaHora(r.resuelto_en)}` : ''}: {r.resolucion}</p>
                <p className="text-carbon-500">
                  {r.decision_pago ? DECISION_PAGO[r.decision_pago] : ''}{Number(r.compensacion_gs) > 0 ? ` · devolución al comprador ${gs(r.compensacion_gs!)}` : ''}
                </p>
              </div>
            )}
          </article>
        );
      }) : <Vacio icono={ShieldCheck} titulo={ver === 'cerrados' ? 'No hay reclamos resueltos' : 'No hay reclamos abiertos'} texto="Acá llegan los reclamos de compradores, los faltantes que informan los proveedores y las entregas fallidas." />)}

      {ver === 'diferencias' && (diferencias.length ? (
        <div className="tarjeta overflow-x-auto">
          <table className="w-full min-w-[820px] text-sm">
            <thead className="text-left text-[12px] text-carbon-500">
              <tr className="border-b border-carbon/10">
                <th className="p-3">Tipo</th><th className="p-3">Lote / pedido</th><th className="p-3">Detalle</th><th className="p-3">Informó</th><th className="p-3">Fecha</th><th className="p-3">Estado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-carbon/5">
              {diferencias.map((d) => (
                <tr key={d.id}>
                  <td className="p-3 font-bold">{TIPOS_DIFERENCIA[d.tipo] ?? d.tipo}</td>
                  <td className="p-3">
                    <Link href={`/admin/mayoristas/lotes/${d.lote.id}`} className="font-bold text-violeta">#{d.lote.numero} {d.lote.nombre}</Link>
                    {d.pedido_numero ? <span className="block text-[12px] text-carbon-500">Pedido #{d.pedido_numero}{d.envio ? ` · ${d.envio}` : ''}</span> : null}
                  </td>
                  <td className="p-3">
                    {d.tipo === 'peso'
                      ? `Estimado ${String(d.peso_esperado_kg ?? '—').replace('.', ',')} kg · declarado ${String(d.peso_real_kg ?? '—').replace('.', ',')} kg`
                      : `${d.unidades > 0 && d.tipo !== 'ajuste' ? `${d.unidades} unidades · ` : ''}${d.descripcion ?? ''}`}
                    {d.resolucion && <span className="block text-[12px] text-carbon-500">{d.resolucion}</span>}
                  </td>
                  <td className="p-3">{QUIEN[d.origen] ?? d.origen}</td>
                  <td className="p-3">{fechaHora(d.creado_en)}</td>
                  <td className="p-3">
                    {d.estado === 'abierta' ? (
                      d.incidencia_id ? <span className="text-[12px] text-carbon-500">Se cierra al resolver el reclamo</span>
                        : <BotonAccion accion={resolverDiferenciaLote} args={[d.id]} texto="Resolver" clase="btn-secundario h-9 px-3 text-[13px]" pedirTexto="¿Qué se hizo? (ej.: se cobró el envío extra, se ajustó el stock)" />
                    ) : <Etiqueta tono="ok">Resuelta</Etiqueta>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <Vacio icono={ShieldCheck} titulo="No hay diferencias" texto="Se registran solas cuando falta mercadería, el peso declarado no coincide o se ajusta el stock de un lote." />)}
    </div>
  );
}
