import Link from 'next/link';
import { Wallet } from 'lucide-react';
import { requerirSesion } from '@/lib/sesion';
import { fecha, gs } from '@/lib/format';
import { ESTADOS_LIQ, type VentaLiq } from '@/lib/liquidacion';
import { Aviso } from '@/components/ui/Aviso';
import { Titulo } from '@/components/ui/Titulo';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { Vacio } from '@/components/ui/Vacio';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Mis cobros' };

const PASOS = [
  ['retenida', 'Mientras el pedido viaja.'],
  ['en_revision', 'El comprador recibió y tiene un rato para revisar.'],
  ['autorizada', 'Ya es tuyo: entra en la próxima transferencia.'],
  ['acreditada', 'Transferido a tu cuenta.'],
] as const;

export default async function MisCobros() {
  const { supabase, user } = await requerirSesion('/vender/cobros');
  const [{ data }, { data: liqs }, { data: vendedor }, { data: cuenta }] = await Promise.all([
    supabase.rpc('liq_ventas', { p_vendedor: null, p_dias: 90 }),
    supabase.from('liquidaciones').select('id, monto_gs, referencia, creado_en').eq('vendedor_id', user.id).order('creado_en', { ascending: false }).limit(20),
    supabase.from('vendedores').select('estado_kyc').eq('perfil_id', user.id).maybeSingle(),
    supabase.from('cuentas_cobro').select('vendedor_id').eq('vendedor_id', user.id).maybeSingle(),
  ]);
  const ventas = (data ?? []) as VentaLiq[];
  const suma = (e: string) => ventas.filter((v) => v.estado === e).reduce((s, v) => s + v.monto, 0);

  return (
    <div className="contenedor max-w-2xl pt-4 md:pt-8">
      <Titulo titulo="Mis cobros" subtitulo="En qué paso está la plata de cada venta" volver="/vender" />
      {vendedor && (vendedor.estado_kyc === 'rechazado' || !cuenta) && (
        <Aviso tipo="alerta">
          {cuenta ? 'No pudimos verificar tus datos y sin eso no podemos transferirte.' : 'Todavía no cargaste la cuenta donde querés cobrar.'}{' '}
          <Link href="/vender/datos" className="font-bold underline">Actualizar mis datos</Link>
        </Aviso>
      )}

      <section className="tarjeta mt-4 p-4 text-sm">
        <ol className="grid gap-3 sm:grid-cols-4">
          {PASOS.map(([e, t], i) => (
            <li key={e}>
              <p className="text-[12px] font-bold text-carbon-500">{i + 1}. {ESTADOS_LIQ[e].nombre}</p>
              <p className="text-lg font-extrabold text-violeta">{gs(suma(e))}</p>
              <p className="text-[12px] text-carbon-500">{t}</p>
            </li>
          ))}
        </ol>
        {(suma('suspendida') > 0 || suma('reclamo') > 0) && (
          <p className="mt-3 rounded-xl bg-alerta-bg p-3 text-alerta">
            {gs(suma('suspendida') + suma('reclamo'))} están frenados por una incidencia o un reclamo. Se liberan apenas Pasamanos lo resuelva.
          </p>
        )}
      </section>

      <h2 className="mb-2 mt-6 font-extrabold text-tinta">Ventas</h2>
      {!ventas.length && <Vacio icono={Wallet} titulo="Todavía no hay ventas cobradas" texto="Cuando vendas, acá ves en qué paso está cada cobro." />}
      <ul className="tarjeta divide-y divide-carbon/5 px-4 text-sm">
        {ventas.map((v) => (
          <li key={v.pedido_id} className="py-3">
            <div className="flex items-center gap-2">
              <Link href={`/vender/ventas/${v.pedido_id}`} className="min-w-0 flex-1 truncate font-bold text-violeta">
                {v.prendas ?? `Venta #${v.compra_numero}`}
              </Link>
              <b>{gs(v.monto)}</b>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-[12px] text-carbon-500">
              <Etiqueta tono={ESTADOS_LIQ[v.estado]?.tono ?? 'gris'}>{ESTADOS_LIQ[v.estado]?.nombre ?? v.estado}</Etiqueta>
              <span>{v.detalle}</span>
              <span>· vendida el {fecha(v.creado_en)}</span>
            </div>
          </li>
        ))}
      </ul>

      {!!liqs?.length && (
        <>
          <h2 className="mb-2 mt-6 font-extrabold text-tinta">Transferencias recibidas</h2>
          <ul className="tarjeta divide-y divide-carbon/5 px-4 text-sm">
            {liqs.map((l) => (
              <li key={l.id} className="flex justify-between py-3">
                <span>{fecha(l.creado_en)} {l.referencia && <span className="text-carbon-500">· ref {l.referencia}</span>}</span>
                <b>{gs(l.monto_gs)}</b>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
