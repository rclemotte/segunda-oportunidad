import { redirect } from 'next/navigation';
import { fechaHora, gs } from '@/lib/format';
import { ESTADOS_PAGO_PE, type EnvioPe, type PagoPe } from '@/lib/enviosPropios';
import { Aviso } from '@/components/ui/Aviso';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { Titulo } from '@/components/ui/Titulo';
import { miComercio } from '../envios/datos';
import { SubirComprobante } from './Comprobante';

export const metadata = { title: 'Pagos · Pasamanos Envíos' };

export default async function PagosEnvios({ searchParams }: { searchParams: { nuevo?: string } }) {
  const { supabase, user, comercio } = await miComercio('/envios/comercio/pagos');
  if (!comercio) redirect('/envios/comercio');
  const [{ data: ps }, { data: es }] = await Promise.all([
    supabase.from('pagos_pe').select('*').eq('comercio_id', comercio.id).order('creado_en', { ascending: false }).limit(100),
    supabase.from('envios_pe').select('id, codigo, pedido_externo, dest_nombre, tarifa_gs, pago_id').eq('comercio_id', comercio.id).not('pago_id', 'is', null),
  ]);
  const pagos = (ps ?? []) as PagoPe[];
  const envios = (es ?? []) as Pick<EnvioPe, 'id' | 'codigo' | 'pedido_externo' | 'dest_nombre' | 'tarifa_gs' | 'pago_id'>[];
  const cuenta = [
    ['Banco', process.env.TRANSFERENCIA_BANCO],
    ['Titular', process.env.TRANSFERENCIA_TITULAR],
    ['Cuenta', process.env.TRANSFERENCIA_CUENTA],
    ['CI / RUC', process.env.TRANSFERENCIA_DOCUMENTO],
    ['Alias', process.env.TRANSFERENCIA_ALIAS],
  ].filter(([, v]) => v);

  return (
    <>
      <Titulo titulo="Pagos de envíos" subtitulo="Por transferencia, antes de que el envío entre a una ruta" volver="/envios/comercio/envios" />
      {searchParams.nuevo && <div className="mb-4"><Aviso tipo="ok">Listo. Transferí el monto exacto, poné la referencia en el concepto y subí el comprobante.</Aviso></div>}
      <section className="tarjeta mb-4 space-y-1 p-5 text-sm">
        <h2 className="mb-1 font-extrabold text-violeta">Datos para transferir</h2>
        {cuenta.length ? cuenta.map(([k, v]) => <p key={k}><span className="text-carbon-500">{k}:</span> <b>{v}</b></p>) : <p className="text-carbon-500">Escribinos para recibir los datos de la cuenta.</p>}
        <p className="pt-1 text-[12px] text-carbon-500">El pago se confirma cuando lo vemos acreditado en el banco, no solo con el comprobante.</p>
      </section>
      <div className="space-y-3">
        {pagos.map((p) => {
          const suyos = envios.filter((e) => e.pago_id === p.id);
          return (
            <div key={p.id} className={`tarjeta space-y-2 p-4 text-sm ${searchParams.nuevo === p.id ? 'ring-2 ring-lima' : ''}`}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-lg font-extrabold text-violeta">{gs(p.monto_gs)}</p>
                  <p>Referencia <b className="font-mono">{p.referencia}</b> (ponela en el concepto)</p>
                </div>
                <Etiqueta tono={ESTADOS_PAGO_PE[p.estado].tono}>{ESTADOS_PAGO_PE[p.estado].nombre}</Etiqueta>
              </div>
              {suyos.length > 0 && <p className="text-carbon-500">{suyos.map((e) => `${e.codigo}${e.pedido_externo ? ` (${e.pedido_externo})` : ''}`).join(', ')}</p>}
              {p.estado === 'pendiente' && <p className="text-[12px] text-carbon-500">Transferí antes del {fechaHora(p.vence_en)}. Si no, se anula y hay que volver a cotizar.</p>}
              {p.motivo && <p className="text-[12px] font-semibold text-error">{p.motivo}</p>}
              {p.prueba && <p className="text-[12px] font-semibold text-alerta">Pago de prueba: no transfieras dinero real.</p>}
              {['pendiente', 'comprobante_recibido', 'rechazado'].includes(p.estado) && <SubirComprobante pago={p.id} usuarioId={user.id} hay={!!p.comprobante_path} />}
            </div>
          );
        })}
        {!pagos.length && <p className="tarjeta p-5 text-sm text-carbon-500">Todavía no generaste pagos. Elegí envíos cotizados en “Mis envíos” y tocá “Pagar por transferencia”.</p>}
      </div>
    </>
  );
}
