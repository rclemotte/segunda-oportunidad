import Link from 'next/link';
import { requerirSesion } from '@/lib/sesion';
import { fecha as fmtFecha, fechaHora, gs } from '@/lib/format';
import { ESTADOS_LIQUIDACION_PE, type LiquidacionPe, type MisCobros } from '@/lib/enviosPropios';
import { Aviso } from '@/components/ui/Aviso';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { Kpi } from '@/components/ui/Kpi';
import { Titulo } from '@/components/ui/Titulo';

export const metadata = { title: 'Mis cobros · Pasamanos Envíos' };
export const dynamic = 'force-dynamic';

export default async function CobrosConductor() {
  const { supabase } = await requerirSesion('/envios/conductor/cobros');
  const [{ data, error }, { data: ls }] = await Promise.all([
    supabase.rpc('pe_mis_cobros'),
    supabase.from('liquidaciones_pe').select('*').order('creado_en', { ascending: false }).limit(30),
  ]);
  const c = data as MisCobros | null;
  if (error || !c) {
    return (
      <>
        <Titulo titulo="Mis cobros" volver="/envios/conductor" />
        <Aviso tipo="info">{error ? `No pudimos cargar tus cobros (${error.message}).` : <>Primero <Link href="/envios/conductor" className="font-bold underline">registrate como conductor</Link>.</>}</Aviso>
      </>
    );
  }
  const liqs = (ls ?? []) as LiquidacionPe[];

  return (
    <>
      <Titulo titulo="Mis cobros" subtitulo="Te pagamos una vez por semana, por transferencia" volver="/envios/conductor" />
      <div className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Kpi titulo="Por liquidar" valor={gs(c.por_liquidar_gs)} nota={`${c.rutas_por_liquidar} rutas terminadas: entran el próximo lunes`} />
          <Kpi titulo="Liquidado, por cobrar" valor={gs(c.pendiente_pago_gs)} nota="Te lo transferimos esta semana" />
          <Kpi titulo="Cobrado" valor={gs(c.cobrado_gs)} nota="Total desde que empezaste" />
        </div>
        {c.cuenta ? (
          <p className="text-sm text-carbon-500">Te depositamos en <b>{c.cuenta}</b>. Para cambiarla, editá tus datos en <Link href="/envios/conductor" className="font-bold text-violeta underline">tu perfil</Link>.</p>
        ) : (
          <Aviso tipo="alerta">Todavía no cargaste tu cuenta bancaria. Sin ella no podemos pagarte: cargala en <Link href="/envios/conductor" className="font-bold underline">tu perfil</Link>.</Aviso>
        )}

        <section className="tarjeta p-5">
          <h2 className="mb-2 font-extrabold text-violeta">Liquidaciones</h2>
          {!liqs.length && <p className="text-sm text-carbon-500">Todavía no tenés liquidaciones. Los lunes juntamos las rutas que terminaste hasta el domingo.</p>}
          <ul className="divide-y divide-carbon/5 text-sm">
            {liqs.map((l) => (
              <li key={l.id} className="flex flex-wrap items-start justify-between gap-2 py-2">
                <div>
                  <p className="font-bold">{l.codigo} · {fmtFecha(l.desde)} al {fmtFecha(l.hasta)}</p>
                  <p className="text-[12px] text-carbon-500">
                    {l.rutas} rutas · {l.entregas} entregas · {gs(l.monto_gs)}
                    {l.ajuste_gs !== 0 && <> · {l.ajuste_gs > 0 ? 'bono' : 'descuento'} {gs(Math.abs(l.ajuste_gs))}{l.ajuste_motivo ? ` (${l.ajuste_motivo})` : ''}</>}
                  </p>
                  {l.estado === 'pagada' && <p className="text-[12px] text-ok">Transferido el {fechaHora(l.pagada_en)} · operación {l.referencia_banco}</p>}
                  {l.estado === 'anulada' && l.motivo_anulacion && <p className="text-[12px] text-carbon-500">{l.motivo_anulacion}. Las rutas pasan a la próxima.</p>}
                </div>
                <div className="text-right">
                  <p className="text-base font-extrabold text-violeta">{gs(l.total_gs)}</p>
                  <Etiqueta tono={ESTADOS_LIQUIDACION_PE[l.estado].tono}>{l.estado === 'pendiente' ? 'Por cobrar' : ESTADOS_LIQUIDACION_PE[l.estado].nombre}</Etiqueta>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section className="tarjeta p-5">
          <h2 className="mb-2 font-extrabold text-violeta">Rutas terminadas (últimos 60 días)</h2>
          {!c.rutas.length && <p className="text-sm text-carbon-500">Todavía no terminaste ninguna ruta.</p>}
          <ul className="divide-y divide-carbon/5 text-sm">
            {c.rutas.map((r) => (
              <li key={r.codigo} className="flex justify-between gap-2 py-2">
                <span>{r.codigo} · {fmtFecha(r.fecha)} · {r.paquetes} paquetes<span className="block text-[12px] text-carbon-500">{r.liquidacion ? `En ${r.liquidacion}` : 'Por liquidar'}</span></span>
                <span className="font-bold">{gs(r.pago_conductor_gs)}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  );
}
