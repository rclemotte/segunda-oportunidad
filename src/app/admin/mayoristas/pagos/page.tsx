import { Wallet } from 'lucide-react';
import { requerirAdmin } from '@/lib/sesion';
import { fecha, gs } from '@/lib/format';
import type { PagoProveedorResumen } from '@/lib/lotes';
import { Aviso } from '@/components/ui/Aviso';
import { Kpi } from '@/components/ui/Kpi';
import { Vacio } from '@/components/ui/Vacio';
import { BotonAccion } from '../../Boton';
import { pagarProveedorLotes, resolverPagoProveedor } from '../actions';

export const dynamic = 'force-dynamic';

export default async function PagosProveedores() {
  const { supabase } = await requerirAdmin();
  const { data } = await supabase.rpc('pagos_proveedores_lotes');
  const provs = (data ?? []) as PagoProveedorResumen[];
  const tot = (k: 'a_pagar_gs' | 'en_camino_gs' | 'retenido_gs' | 'pagado_gs') => gs(provs.reduce((a, p) => a + Number(p[k]), 0));

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi titulo="A pagar" valor={tot('a_pagar_gs')} nota="Recepción confirmada" />
        <Kpi titulo="En camino" valor={tot('en_camino_gs')} nota="Se pagan al recibirlos" />
        <Kpi titulo="Retenido por reclamos" valor={tot('retenido_gs')} />
        <Kpi titulo="Pagado" valor={tot('pagado_gs')} />
      </div>
      <Aviso tipo="info">
        Al proveedor se le paga su precio neto más la preparación, cuando el comprador confirma que recibió (o a los 5 días de entregado sin respuesta).
        Transferí el total y marcalo pagado con la referencia: el proveedor recibe el aviso.
      </Aviso>
      {!provs.length && <Vacio icono={Wallet} titulo="Todavía no hay ventas de lotes" />}
      {provs.map((p) => (
        <article key={p.id} className="tarjeta space-y-3 p-4 text-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-lg font-extrabold text-violeta">{p.nombre}</p>
              <p className="text-carbon-500">{p.razon_social} · RUC {p.ruc} · {p.telefono}</p>
              {p.cuenta.numero ? (
                <p className="mt-1">{p.cuenta.banco} · Cuenta <b>{p.cuenta.numero}</b> · {p.cuenta.titular}{p.cuenta.documento ? ` (${p.cuenta.documento})` : ''}{p.cuenta.alias ? ` · alias ${p.cuenta.alias}` : ''}</p>
              ) : (
                <p className="mt-1 font-bold text-error">Todavía no cargó su cuenta bancaria</p>
              )}
            </div>
            <div className="text-right">
              <p className="text-carbon-500">A pagar ({p.a_pagar_n} pedidos)</p>
              <p className="text-2xl font-extrabold text-violeta">{gs(p.a_pagar_gs)}</p>
              {Number(p.a_pagar_gs) > 0 && (
                <div className="mt-2">
                  <BotonAccion accion={pagarProveedorLotes} args={[p.id]} texto="Marcar pagado" clase="btn-lima h-10 px-4 text-sm"
                    pedirTexto={`Transferiste ${gs(p.a_pagar_gs)} a ${p.nombre}? Referencia de la transferencia:`} />
                </div>
              )}
            </div>
          </div>
          <p className="text-[13px] text-carbon-500">En camino {gs(p.en_camino_gs)} · retenido {gs(p.retenido_gs)} · pagado en total {gs(p.pagado_gs)}</p>
          {p.reclamos.length > 0 && (
            <div className="space-y-2">
              <p className="font-bold text-error">Reclamos de compradores</p>
              {p.reclamos.map((r) => (
                <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-error-bg p-3">
                  <div>
                    <p className="font-bold">{r.codigo} · pedido #{r.numero} · {gs(r.monto_gs)}</p>
                    <p>{r.nota}{r.en ? ` · ${fecha(r.en)}` : ''}</p>
                  </div>
                  <div className="flex gap-2">
                    <BotonAccion accion={resolverPagoProveedor} args={[r.id, 'si']} texto="Resuelto: pagar" clase="btn-secundario h-9 px-3 text-[13px]" pedirTexto="¿Cómo se resolvió? (queda en el pedido)" />
                    <BotonAccion accion={resolverPagoProveedor} args={[r.id, 'no']} texto="No pagar" clase="btn-secundario h-9 px-3 text-[13px] text-error" pedirTexto="¿Por qué no se paga? (queda en el pedido)" />
                  </div>
                </div>
              ))}
            </div>
          )}
        </article>
      ))}
    </div>
  );
}
