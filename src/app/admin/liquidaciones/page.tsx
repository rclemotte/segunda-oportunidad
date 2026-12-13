import { Wallet } from 'lucide-react';
import { requerirAdmin } from '@/lib/sesion';
import { fecha, gs } from '@/lib/format';
import { Vacio } from '@/components/ui/Vacio';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { ESTADOS_LIQ, type VentaLiq } from '@/lib/liquidacion';
import { BotonAccion } from '../Boton';
import { liquidar } from '../actions';

export default async function Liquidaciones({ searchParams }: { searchParams: { tab?: string } }) {
  const tab = searchParams.tab === 'pendientes' || searchParams.tab === 'acreditadas' ? searchParams.tab : 'autorizadas';
  const { supabase } = await requerirAdmin();
  const [{ data: saldos }, { data: historial }, { data: liq }] = await Promise.all([
    supabase.from('saldos_vendedor').select('*').gt('disponible_gs', 0),
    supabase.from('liquidaciones').select('*, vendedores(alias)').order('creado_en', { ascending: false }).limit(30),
    supabase.rpc('liq_ventas', { p_vendedor: null, p_dias: 60 }),
  ]);
  // Ventas que todavía no se pueden transferir (0041): por qué esperan
  const esperando = ((liq ?? []) as VentaLiq[])
    .filter((v) => ['retenida', 'en_revision', 'reclamo', 'suspendida'].includes(v.estado))
    .sort((a, b) => ESTADOS_LIQ[b.estado].orden - ESTADOS_LIQ[a.estado].orden || a.creado_en.localeCompare(b.creado_en));
  const totalEsperando = (e: string) => esperando.filter((v) => v.estado === e).reduce((s, v) => s + v.monto, 0);

  const ids = (saldos ?? []).map((s) => s.vendedor_id);
  const { data: vendedores } = ids.length
    ? await supabase.from('vendedores').select('perfil_id, alias, estado_kyc, cuentas_cobro(banco, tipo_cuenta, numero_cuenta, titular, ci_titular, verificada)').in('perfil_id', ids)
    : { data: [] };

  return (
    <div className="space-y-6">
      {tab === 'autorizadas' && (
      <section>
        <h2 className="mb-1 text-lg font-extrabold text-tinta">Autorizadas para transferir</h2>
        <p className="mb-3 text-sm text-carbon-500">
          La app autoriza sola cada venta cuando se confirma la entrega y no hay incidencias abiertas. Transferí desde la banca web y tocá &quot;Marcar acreditada&quot; con la referencia. Solo se paga a vendedores aprobados con la cuenta verificada.
        </p>
        {!saldos?.length && <Vacio icono={Wallet} titulo="No hay saldos disponibles" texto="Aparecen cuando un comprador confirma que recibió su pedido." />}
        <div className="space-y-3">
          {(saldos ?? []).map((s) => {
            const v = (vendedores ?? []).find((x) => x.perfil_id === s.vendedor_id) as unknown as {
              alias: string;
              estado_kyc: string;
              cuentas_cobro: { banco: string; tipo_cuenta: string; numero_cuenta: string; titular: string; ci_titular: string; verificada: boolean } | null;
            } | undefined;
            const c = v?.cuentas_cobro;
            const habilitado = v?.estado_kyc === 'aprobado' && c?.verificada;
            return (
              <article key={s.vendedor_id} className="tarjeta flex flex-wrap items-center gap-4 p-4 text-sm">
                <div className="flex-1">
                  <p className="font-extrabold text-violeta">{v?.alias}</p>
                  <p>{c ? `${c.banco} · ${c.tipo_cuenta.replace('_', ' ')} · ${c.numero_cuenta}` : 'Sin cuenta cargada'}</p>
                  <p className="text-carbon-500">{c?.titular} · {c?.ci_titular}</p>
                  {!habilitado && <p className="font-bold text-alerta">Falta aprobar al vendedor o verificar la cuenta.</p>}
                </div>
                <p className="text-xl font-extrabold text-violeta">{gs(s.disponible_gs)}</p>
                {habilitado && (
                  <BotonAccion accion={liquidar} args={[s.vendedor_id]} texto="Marcar acreditada" pedirTexto={`¿Transferiste ${gs(s.disponible_gs)}? Número de operación o referencia:`} />
                )}
              </article>
            );
          })}
        </div>
      </section>
      )}

      {tab === 'pendientes' && !liq && <p className="text-sm text-carbon-500">Nada en espera.</p>}
      {tab === 'pendientes' && liq && (
        <section>
          <h2 className="mb-1 text-lg font-extrabold text-tinta">Todavía no se pueden transferir</h2>
          <div className="mb-3 flex flex-wrap gap-2 text-[12px]">
            {['suspendida', 'pendiente_acreditacion', 'reclamo', 'en_revision', 'retenida'].map((e) => (
              <span key={e} className="rounded-full bg-white px-3 py-1 shadow-tarjeta">
                {ESTADOS_LIQ[e].nombre}: <b>{gs(totalEsperando(e))}</b>
              </span>
            ))}
          </div>
          {!esperando.length && <p className="text-sm text-carbon-500">Nada en espera.</p>}
          <ul className="tarjeta divide-y divide-carbon/5 px-4 text-sm">
            {esperando.map((v) => (
              <li key={v.pedido_id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3">
                <Etiqueta tono={ESTADOS_LIQ[v.estado].tono}>{ESTADOS_LIQ[v.estado].nombre}</Etiqueta>
                <span className="min-w-0 flex-1">
                  <b>{v.vendedor}</b> · compra #{v.compra_numero} <span className="text-carbon-500">· {v.detalle}</span>
                </span>
                <b>{gs(v.monto)}</b>
              </li>
            ))}
          </ul>
        </section>
      )}

      {tab === 'acreditadas' && (
      <section>
        <h2 className="mb-3 text-lg font-extrabold text-tinta">Acreditadas</h2>
        <ul className="tarjeta divide-y divide-carbon/5 px-4 text-sm">
          {(historial ?? []).map((l) => (
            <li key={l.id} className="flex justify-between py-3">
              <span>{(l.vendedores as { alias: string } | null)?.alias} · {fecha(l.creado_en)} {l.referencia && <span className="text-carbon-500">· ref {l.referencia}</span>}</span>
              <b>{gs(l.monto_gs)}</b>
            </li>
          ))}
          {!historial?.length && <li className="py-3 text-carbon-500">Todavía no hay liquidaciones.</li>}
        </ul>
      </section>
      )}
    </div>
  );
}
