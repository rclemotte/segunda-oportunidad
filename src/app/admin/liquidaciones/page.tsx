import { Wallet } from 'lucide-react';
import { requerirAdmin } from '@/lib/sesion';
import { fecha, gs } from '@/lib/format';
import { Vacio } from '@/components/ui/Vacio';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { linkWhatsapp } from '@/lib/whatsapp';
import { mensajePago } from '@/lib/mensajePago';
import { ESTADOS_LIQ } from '@/lib/liquidacion';
import { pagosAVendedores } from '@/lib/pagosVendedores';
import { TarjetaPagoVendedor } from '@/components/pagos/TarjetaPagoVendedor';

export default async function Liquidaciones({ searchParams }: { searchParams: { tab?: string } }) {
  const tab = searchParams.tab === 'pendientes' || searchParams.tab === 'acreditadas' ? searchParams.tab : 'autorizadas';
  const { supabase } = await requerirAdmin();
  const [{ pagos, ventas, error }, { data: historial }] = await Promise.all([
    pagosAVendedores(supabase),
    supabase.from('liquidaciones').select('*, vendedores(alias, vendedores_privado(nombre_completo, whatsapp))').order('creado_en', { ascending: false }).limit(30),
  ]);
  // Ventas que todavía no se pueden transferir (0041): por qué esperan
  const esperando = ventas
    .filter((v) => ['retenida', 'en_revision', 'reclamo', 'suspendida'].includes(v.estado))
    .sort((a, b) => ESTADOS_LIQ[b.estado].orden - ESTADOS_LIQ[a.estado].orden || a.creado_en.localeCompare(b.creado_en));
  const totalEsperando = (e: string) => esperando.filter((v) => v.estado === e).reduce((s, v) => s + v.monto, 0);

  return (
    <div className="space-y-6">
      {error && <p className="text-sm text-error">{error}</p>}
      {tab === 'autorizadas' && (
      <section>
        <h2 className="mb-1 text-lg font-extrabold text-tinta">Autorizadas para transferir</h2>
        <p className="mb-3 text-sm text-carbon-500">
          La app autoriza sola cada venta cuando se confirma la entrega y no hay incidencias abiertas. Transferí desde la banca web y tocá &quot;Ya le transferí&quot; con la referencia. Solo se paga a vendedores aprobados con la cuenta verificada.
        </p>
        {!pagos.length && !error && <Vacio icono={Wallet} titulo="No hay saldos disponibles" texto="Aparecen cuando un comprador confirma que recibió su pedido." />}
        <div className="space-y-3">
          {pagos.map((p) => <TarjetaPagoVendedor key={p.vendedor_id} pago={p} />)}
        </div>
      </section>
      )}

      {tab === 'pendientes' && (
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
          {(historial ?? []).map((l) => {
            const v = l.vendedores as { alias: string; vendedores_privado: { nombre_completo: string; whatsapp: string } | null } | null;
            const wa = linkWhatsapp(
              v?.vendedores_privado?.whatsapp,
              mensajePago({ nombre: v?.vendedores_privado?.nombre_completo ?? null, alias: v?.alias ?? '', monto: Number(l.monto_gs), referencia: l.referencia }),
            );
            return (
            <li key={l.id} className="flex flex-wrap items-center justify-between gap-x-3 py-3">
              <span className="mr-auto">{v?.alias} · {fecha(l.creado_en)} {l.referencia && <span className="text-carbon-500">· ref {l.referencia}</span>}</span>
              {wa && <a href={wa} target="_blank" rel="noreferrer" className="font-bold text-violeta underline">Avisarle por WhatsApp</a>}
              <b>{gs(l.monto_gs)}</b>
            </li>
            );
          })}
          {!historial?.length && <li className="py-3 text-carbon-500">Todavía no hay liquidaciones.</li>}
        </ul>
      </section>
      )}
    </div>
  );
}
