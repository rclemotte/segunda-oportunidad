import Link from 'next/link';
import { redirect } from 'next/navigation';
import { PackageOpen, Printer } from 'lucide-react';
import { fecha, fechaHora, gs } from '@/lib/format';
import { ESTADOS_ENVIO_LOTE, PAGOS_PROVEEDOR, type EnvioLoteProveedor } from '@/lib/lotes';
import { Aviso } from '@/components/ui/Aviso';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { Kpi } from '@/components/ui/Kpi';
import { Titulo } from '@/components/ui/Titulo';
import { Vacio } from '@/components/ui/Vacio';
import { miProveedor } from '../datos';
import { Deshacer, Faltante, Preparar } from './Preparar';
import { Imprimir } from './Imprimir';

export const metadata = { title: 'Pedidos para preparar' };

const MODALIDAD: Record<string, string> = { domicilio: 'Transportadora a domicilio', sucursal: 'Transportadora · retiro en sucursal', flete: 'Flete (lo coordina Pasamanos)' };

export default async function PedidosProveedor({ searchParams }: { searchParams: { ver?: string } }) {
  const { supabase, user, proveedor } = await miProveedor('/proveedor/pedidos');
  if (!proveedor || proveedor.estado !== 'aprobado') redirect('/proveedor');
  const { data } = await supabase.rpc('mis_envios_lote');
  const todos = (data ?? []) as EnvioLoteProveedor[];
  const ver = searchParams.ver ?? 'preparar';
  const lista = todos.filter((e) => (ver === 'preparar' ? e.estado === 'preparando' : ver === 'listos' ? e.estado === 'listo' : !['preparando', 'listo'].includes(e.estado)));
  const n = (f: (e: EnvioLoteProveedor) => boolean) => todos.filter(f).length;
  const sinDeposito = !proveedor.deposito_direccion || !proveedor.deposito_ciudad;

  return (
    <>
      <Titulo titulo="Pedidos para preparar" subtitulo="Una orden por comprador: armá y embalá cada pedido por separado" volver="/proveedor" />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi titulo="Para preparar" valor={String(n((e) => e.estado === 'preparando'))} />
        <Kpi titulo="Esperando retiro" valor={String(n((e) => e.estado === 'listo'))} />
        <Kpi titulo="En camino" valor={String(n((e) => ['retirado', 'en_transito', 'disponible_retiro', 'en_reparto'].includes(e.estado)))} />
        <Kpi titulo="A cobrar" valor={gs(todos.filter((e) => e.pago_proveedor === 'a_pagar').reduce((a, e) => a + e.monto_gs, 0))} nota="Ver cobros" />
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {[['preparar', 'Para preparar'], ['listos', 'Esperando retiro'], ['enviados', 'Enviados']].map(([v, t]) => (
          <Link key={v} href={`?ver=${v}`} className={`chip ${ver === v ? 'chip-activo' : ''}`}>{t}</Link>
        ))}
        <Link href="/proveedor/cobros" className="ml-auto text-sm font-bold text-violeta">Mis cobros →</Link>
      </div>
      {sinDeposito && <div className="mb-4"><Aviso tipo="alerta">Completá la dirección de tu depósito en <Link href="/proveedor/datos" className="font-bold underline">Mis datos</Link> para que podamos programar el retiro.</Aviso></div>}
      {ver === 'preparar' && lista.length > 0 && (
        <div className="mb-4">
          <Aviso tipo="info">
            Embalá cada pedido por separado y escribí el código (por ejemplo <b>{lista[0].codigo}</b>) bien visible en cada paquete. Cuando marcás &quot;Listo&quot;,
            lo sumamos al retiro de tu depósito del próximo día hábil (pedidos listos antes de las 12:00 se retiran el mismo día).
          </Aviso>
        </div>
      )}
      {lista.length ? (
        <div className="space-y-3">
          {lista.map((e) => {
            const est = ESTADOS_ENVIO_LOTE[e.estado];
            return (
              <article key={e.id} className="tarjeta space-y-3 p-4 text-sm">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-lg font-extrabold text-violeta">{e.codigo}</p>
                    <p className="text-carbon-500">
                      Lote #{e.lote.numero} {e.lote.nombre} · {e.unidades} unidades · destino {e.ciudad ?? '—'} · {MODALIDAD[e.modalidad]}
                    </p>
                  </div>
                  <Etiqueta tono={est.tono}>{est.nombre}</Etiqueta>
                </div>
                <div className="grid gap-3 md:grid-cols-[1fr_auto]">
                  <div className="rounded-2xl border border-carbon/10 p-3">
                    <p className="mb-1 font-bold">Qué armar</p>
                    <ul className="max-h-56 overflow-y-auto text-[13px]">{e.lineas.map((l, i) => <li key={i}>☐ {l.cantidad} × {l.descripcion}</li>)}</ul>
                  </div>
                  <div className="space-y-1 text-[13px] md:w-56">
                    <p>Recibís <b>{gs(e.monto_gs)}</b></p>
                    {Number(e.descuento_gs) > 0 && <p className="text-error">Descuento por reclamo: {gs(e.descuento_gs!)}</p>}
                    <Etiqueta tono={PAGOS_PROVEEDOR[e.pago_proveedor].tono}>{PAGOS_PROVEEDOR[e.pago_proveedor].nombre}</Etiqueta>
                    <p className="text-carbon-500">Confirmado el {fechaHora(e.creado_en)}</p>
                    <Imprimir />
                  </div>
                </div>
                {e.estado === 'preparando' && e.faltante_informado && (
                  <Aviso tipo="alerta">Avisaste que te falta mercadería. Esperá nuestra respuesta antes de armar el pedido.</Aviso>
                )}
                {e.estado === 'preparando' && !e.faltante_informado && <Preparar envioId={e.id} usuarioId={user.id} pesoEstimado={e.peso_estimado_kg} />}
                {e.estado === 'preparando' && !e.faltante_informado && <Faltante envioId={e.id} unidades={e.unidades} />}
                {e.estado === 'listo' && e.retiro && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-lavanda p-3">
                    <p>
                      {e.paquetes} paquete(s) · {String(e.peso_kg).replace('.', ',')} kg · Retiro <b>{e.retiro.codigo}</b> el <b>{fecha(e.retiro.fecha)}</b>
                      {e.transportadora ? ` por ${e.transportadora}` : ' (flete de Pasamanos)'}
                    </p>
                    <Deshacer envioId={e.id} />
                  </div>
                )}
                {!['preparando', 'listo'].includes(e.estado) && (
                  <p className="text-[13px] text-carbon-500">
                    {e.retirado_en ? `Retirado el ${fechaHora(e.retirado_en)}` : ''}{e.entregado_en ? ` · entregado el ${fechaHora(e.entregado_en)}` : ''}
                    {e.recepcion === 'conforme' ? ' · el comprador confirmó que lo recibió' : e.recepcion === 'reclamo' ? ' · el comprador hizo un reclamo' : ''}
                  </p>
                )}
              </article>
            );
          })}
        </div>
      ) : (
        <Vacio icono={ver === 'preparar' ? PackageOpen : Printer} titulo={ver === 'preparar' ? 'No tenés pedidos para preparar' : 'No hay pedidos en esta lista'}
          texto="Cuando un comprador paga un lote tuyo, te aparece acá lo que tenés que armar." />
      )}
    </>
  );
}
