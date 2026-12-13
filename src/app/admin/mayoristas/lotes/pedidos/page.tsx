import Link from 'next/link';
import { requerirAdmin } from '@/lib/sesion';
import { fechaHora, gs } from '@/lib/format';
import { linkWhatsapp } from '@/lib/whatsapp';
import { ESTADOS_ENVIO_LOTE, ESTADOS_PEDIDO_LOTE, PAGOS_PROVEEDOR, type EstadoEnvioLote, MODALIDADES_COMPRA, nombreLogistica, type PedidoLote } from '@/lib/lotes';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { Kpi } from '@/components/ui/Kpi';
import { BotonAccion } from '../../../Boton';
import { cancelarPedidoLoteAdmin, cotizarEnvioLote, marcarReintegrado, validarPagoLote } from '../../actions';

export const dynamic = 'force-dynamic';

const FILTROS = [
  { v: 'pendientes', t: 'Para atender' },
  { v: 'colectivas', t: 'Compras colectivas' },
  { v: 'devoluciones', t: 'Devoluciones' },
  { v: 'pagado', t: 'Pagados' },
  { v: 'cerrados', t: 'Cancelados, vencidos y devueltos' },
  { v: 'todos', t: 'Todos' },
];

type Fila = PedidoLote & { vendedores: { alias: string } | null; envios_lote: { codigo: string; estado: EstadoEnvioLote; guia: string | null } | null };

export default async function PedidosLotesAdmin({ searchParams }: { searchParams: { ver?: string } }) {
  const { supabase } = await requerirAdmin();
  const ver = searchParams.ver ?? 'pendientes';
  const { data } = await supabase
    .from('pedidos_lote')
    .select('*, lotes(numero, nombre, fotos), vendedores(alias), pedido_lote_items(cantidad, descripcion, neto_unidad_gs), envios_lote(codigo, estado, guia)')
    .order('creado_en', { ascending: false })
    .limit(300);
  const todos = (data ?? []) as unknown as Fila[];
  const pedidos = todos.filter((p) =>
    ver === 'todos' ? true
      : ver === 'pagado' ? p.estado === 'pagado'
      : ver === 'colectivas' ? p.modalidad === 'colectiva' && !['cancelado', 'vencido', 'reintegrado'].includes(p.estado)
      : ver === 'devoluciones' ? p.estado === 'a_reintegrar'
      : ver === 'cerrados' ? ['cancelado', 'vencido', 'reintegrado'].includes(p.estado)
      : ['cotizando_envio', 'esperando_pago', 'pago_en_revision', 'a_reintegrar'].includes(p.estado)
        || (p.estado === 'anotado' && p.envio_a_cotizar && p.envio_gs == null),
  );
  const urls = await Promise.all(
    pedidos.map(async (p) => {
      if (!p.comprobante_path || !['pago_en_revision', 'a_reintegrar'].includes(p.estado)) return null;
      const { data: u } = await supabase.storage.from('comprobantes').createSignedUrl(p.comprobante_path, 600);
      return u?.signedUrl ?? null;
    }),
  );
  const pagados = todos.filter((p) => p.estado === 'pagado' && p.confirmado !== false);
  const n = (e: string) => todos.filter((p) => p.estado === e).length;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Kpi titulo="Pagos por validar" valor={String(n('pago_en_revision'))} />
        <Kpi titulo="Envíos por cotizar" valor={String(n('cotizando_envio'))} />
        <Kpi titulo="Esperando pago" valor={String(n('esperando_pago'))} nota={`${n('anotado')} anotados en colectivas`} />
        <Kpi titulo="Dinero por devolver" valor={String(n('a_reintegrar'))} nota={gs(todos.filter((p) => p.estado === 'a_reintegrar').reduce((a, p) => a + Number(p.total_gs ?? p.precio_gs), 0))} />
        <Kpi titulo="Contribución Pasamanos" valor={gs(pagados.reduce((a, p) => a + Number(p.cotizacion?.contribucion_gs ?? 0), 0))} nota={`${pagados.length} pedidos pagados`} />
      </div>
      <div className="flex flex-wrap gap-2">
        {FILTROS.map((f) => <Link key={f.v} href={`?ver=${f.v}`} className={`chip ${ver === f.v ? 'chip-activo' : ''}`}>{f.t}</Link>)}
      </div>
      {!pedidos.length && <p className="text-sm text-carbon-500">No hay pedidos en esta bandeja.</p>}
      {pedidos.map((p, i) => {
        const est = p.estado === 'pagado' && p.confirmado === false ? { nombre: 'Pagado · esperando objetivo', tono: 'violeta' as const } : ESTADOS_PEDIDO_LOTE[p.estado];
        const w = linkWhatsapp(p.entrega.telefono);
        return (
          <article key={p.id} className="tarjeta space-y-3 p-4 text-sm">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="font-bold text-violeta">
                  Pedido #{p.numero} · <Link href={`/admin/mayoristas/lotes/${p.lote_id}`} className="underline">Lote #{p.lotes?.numero} {p.lotes?.nombre}</Link>
                </p>
                <p className="text-carbon-500">
                  {p.vendedores?.alias} · {MODALIDADES_COMPRA[p.modalidad]?.nombre} · {p.unidades} unidades{p.peso_kg ? ` · ${String(p.peso_kg).replace('.', ',')} kg` : ' · peso sin declarar'} · {fechaHora(p.creado_en)}
                </p>
              </div>
              <Etiqueta tono={est.tono}>{est.nombre}</Etiqueta>
            </div>
            <div className="grid gap-3 md:grid-cols-3">
              <div className="rounded-2xl bg-fondo p-3">
                <p className="font-bold">Montos</p>
                <p>Proveedor (neto + preparación): {gs(p.neto_gs + p.preparacion_gs)}</p>
                <p className="text-ok">Contribución Pasamanos: {gs(p.cotizacion?.contribucion_gs)}</p>
                <p>Mercadería: {gs(p.precio_gs)} · Envío: {p.envio_gs != null ? gs(p.envio_gs) : 'a cotizar'}</p>
                <p className="font-bold text-violeta">Total: {p.total_gs != null ? gs(p.total_gs) : '—'}</p>
              </div>
              <div className="rounded-2xl bg-fondo p-3">
                <p className="font-bold">Entrega · {nombreLogistica(p.envio_modalidad)}</p>
                <p>{p.entrega.nombre} · CI {p.entrega.ci}</p>
                <p>{[p.entrega.direccion, p.entrega.ciudad, p.entrega.departamento].filter(Boolean).join(', ')}</p>
                {p.entrega.referencia && <p className="text-carbon-500">{p.entrega.referencia}</p>}
                {w ? <a href={w} target="_blank" rel="noreferrer" className="font-bold text-violeta">{p.entrega.telefono} ↗</a> : <p>{p.entrega.telefono}</p>}
              </div>
              <details className="rounded-2xl bg-fondo p-3">
                <summary className="cursor-pointer font-bold">Qué incluye ({p.pedido_lote_items?.length ?? 0} líneas)</summary>
                <ul className="mt-1 max-h-40 overflow-y-auto text-[13px]">{p.pedido_lote_items?.map((l, j) => <li key={j}>{l.cantidad} × {l.descripcion}</li>)}</ul>
              </details>
            </div>
            {p.envios_lote && (
              <p className="flex flex-wrap items-center gap-2 text-[13px]">
                Envío <b>{p.envios_lote.codigo}</b>{p.envios_lote.guia ? ` · guía ${p.envios_lote.guia}` : ''}
                <Etiqueta tono={ESTADOS_ENVIO_LOTE[p.envios_lote.estado].tono}>{ESTADOS_ENVIO_LOTE[p.envios_lote.estado].nombre}</Etiqueta>
                {p.recepcion && <span>· recepción {p.recepcion === 'conforme' ? 'confirmada' : p.recepcion === 'reclamo' ? 'con reclamo' : 'pendiente'}</span>}
                {p.pago_proveedor && <Etiqueta tono={PAGOS_PROVEEDOR[p.pago_proveedor].tono}>Proveedor: {PAGOS_PROVEEDOR[p.pago_proveedor].nombre}</Etiqueta>}
              </p>
            )}
            {p.motivo && <p className="text-[13px] text-carbon-500">Nota: {p.motivo}</p>}
            <div className="flex flex-wrap items-center gap-2">
              {urls[i] && <a href={urls[i]!} target="_blank" rel="noreferrer" className="btn-secundario h-10 px-4 text-sm">Ver comprobante ↗</a>}
              {p.estado === 'pago_en_revision' && (
                <>
                  <BotonAccion accion={validarPagoLote} args={[p.id, 'si']} texto="Aprobar pago" clase="btn-acento h-10 px-4 text-sm" confirmar={`¿Confirmás que entraron ${gs(p.total_gs)}?`} />
                  <BotonAccion accion={validarPagoLote} args={[p.id, 'no']} texto="Rechazar comprobante" clase="btn-secundario h-10 px-4 text-sm" pedirTexto="¿Qué pasó con el comprobante? (lo ve el comprador)" />
                </>
              )}
              {p.estado === 'a_reintegrar' && (
                <BotonAccion accion={marcarReintegrado} args={[p.id]} texto="Ya devolví el dinero" clase="btn-acento h-10 px-4 text-sm"
                  pedirTexto={`Devolvé ${gs(p.total_gs ?? p.precio_gs)} a la cuenta del comprador. Nota para el comprador (opcional, ej. "Transferencia del 13/12"):`} />
              )}
              {(p.estado === 'cotizando_envio' || (p.estado === 'anotado' && p.envio_a_cotizar && p.envio_gs == null)) && (
                <BotonAccion accion={cotizarEnvioLote} args={[p.id]} texto="Cargar costo de envío" clase="btn-acento h-10 px-4 text-sm" pedirTexto={`Costo del envío en Gs. (${p.peso_kg ? `${p.peso_kg} kg` : 'peso sin declarar'}, ${p.entrega.ciudad})`} />
              )}
              {['anotado', 'cotizando_envio', 'esperando_pago', 'pago_en_revision'].includes(p.estado) && (
                <BotonAccion accion={cancelarPedidoLoteAdmin} args={[p.id]} texto="Cancelar" clase="btn-secundario h-10 px-4 text-sm text-error" pedirTexto="Motivo de la cancelación (lo ve el comprador)" />
              )}
            </div>
          </article>
        );
      })}
    </div>
  );
}
