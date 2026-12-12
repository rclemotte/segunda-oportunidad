import { redirect } from 'next/navigation';
import { Wallet } from 'lucide-react';
import { fecha, gs } from '@/lib/format';
import { PAGOS_PROVEEDOR, type EnvioLoteProveedor } from '@/lib/lotes';
import { Aviso } from '@/components/ui/Aviso';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { Kpi } from '@/components/ui/Kpi';
import { Titulo } from '@/components/ui/Titulo';
import { Vacio } from '@/components/ui/Vacio';
import { miProveedor } from '../datos';
import { FormCuenta } from './FormCuenta';

export const metadata = { title: 'Mis cobros de lotes' };

export default async function CobrosProveedor() {
  const { supabase, proveedor } = await miProveedor('/proveedor/cobros');
  if (!proveedor || proveedor.estado !== 'aprobado') redirect('/proveedor');
  const { data } = await supabase.rpc('mis_envios_lote');
  const envios = (data ?? []) as EnvioLoteProveedor[];
  const suma = (f: (e: EnvioLoteProveedor) => boolean) => gs(envios.filter(f).reduce((a, e) => a + e.monto_gs, 0));

  return (
    <>
      <Titulo titulo="Mis cobros" subtitulo="Te pagamos tu precio neto y la preparación cuando el comprador confirma que recibió" volver="/proveedor" />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi titulo="En camino" valor={suma((e) => e.pago_proveedor === 'pendiente')} nota="Se pagan al recibirlos" />
        <Kpi titulo="A pagar" valor={suma((e) => e.pago_proveedor === 'a_pagar')} nota="En el próximo pago" />
        <Kpi titulo="Retenido" valor={suma((e) => e.pago_proveedor === 'retenido')} nota="Por reclamos" />
        <Kpi titulo="Cobrado" valor={suma((e) => e.pago_proveedor === 'pagado')} />
      </div>
      {!proveedor.cuenta_numero && <div className="mb-4"><Aviso tipo="alerta">Cargá tu cuenta bancaria para que podamos pagarte.</Aviso></div>}
      <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
        <section className="tarjeta space-y-2 p-5 text-sm">
          <h2 className="text-lg font-extrabold text-violeta">Detalle por pedido</h2>
          {envios.length ? envios.map((e) => (
            <div key={e.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-fondo p-3">
              <div>
                <p className="font-bold">{e.codigo} · Lote #{e.lote.numero} · {e.unidades} unidades</p>
                <p className="text-[12px] text-carbon-500">
                  {e.pago_proveedor === 'pagado' && e.pago_proveedor_en ? `Pagado el ${fecha(e.pago_proveedor_en)} · ${e.pago_proveedor_ref ?? ''}`
                    : e.recepcion_en ? `Recibido el ${fecha(e.recepcion_en)}` : `Confirmado el ${fecha(e.creado_en)}`}
                </p>
              </div>
              <div className="text-right">
                <p className="font-bold text-violeta">{gs(e.monto_gs)}</p>
                <Etiqueta tono={PAGOS_PROVEEDOR[e.pago_proveedor].tono}>{PAGOS_PROVEEDOR[e.pago_proveedor].nombre}</Etiqueta>
              </div>
            </div>
          )) : <Vacio icono={Wallet} titulo="Todavía no hay ventas" />}
        </section>
        <FormCuenta p={proveedor} />
      </div>
    </>
  );
}
