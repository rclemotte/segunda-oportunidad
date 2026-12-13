import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requerirAdmin } from '@/lib/sesion';
import { fechaHora, gs } from '@/lib/format';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { CONCEPTOS_FONDOS, ESTADOS_PAGO, MEDIOS_PAGO } from '@/lib/pagos/estados';
import { AccionesPago } from '../AccionesPago';

export const dynamic = 'force-dynamic';

type Evento = { id: number; estado_anterior: string | null; estado: string; monto_gs: number | null; fuente: string; nota: string; creado_en: string };
type Asignacion = { id: number; concepto: string; tercero: boolean; monto_gs: number; vendedores: { alias: string } | null };
const FUENTE: Record<string, string> = { sistema: 'Sistema', admin: 'Admin', pasarela: 'Procesadora' };

export default async function Cobro({ params }: { params: { id: string } }) {
  const { supabase } = await requerirAdmin();
  const [{ data }, { data: ev }, { data: asg }, { data: des }] = await Promise.all([
    supabase.from('pagos').select('*, compras(numero), pedidos_lote(numero), entidades_financieras(nombre)').eq('id', params.id).maybeSingle(),
    supabase.from('pago_eventos').select('*').eq('pago_id', params.id).order('creado_en'),
    supabase.from('pago_asignaciones').select('id, concepto, tercero, monto_gs, vendedores(alias)').eq('pago_id', params.id).order('id'),
    supabase.rpc('pago_desglose', { p_pago: params.id }),
  ]);
  if (!data) notFound();
  const p = data as Record<string, any>;
  const eventos = (ev ?? []) as Evento[];
  const asignaciones = (asg ?? []) as unknown as Asignacion[];
  const terceros = asignaciones.filter((a) => a.tercero).reduce((s, a) => s + Number(a.monto_gs), 0);
  const propios = asignaciones.filter((a) => !a.tercero).reduce((s, a) => s + Number(a.monto_gs), 0);
  const d = (des ?? {}) as { comision_gs?: number; margen_logistico_gs?: number; margen_abastecimiento_gs?: number };
  const e = ESTADOS_PAGO[p.estado] ?? ESTADOS_PAGO.iniciado;

  return (
    <div className="max-w-4xl space-y-5">
      <Link href="/admin/financieras/cobros" className="text-sm font-bold text-violeta">← Cobros</Link>
      <section className="tarjeta space-y-3 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-extrabold text-violeta">Cobro #{p.numero} · {gs(p.monto_gs)}</h2>
            <p className="text-sm text-carbon-500">
              {p.origen === 'compra' ? `Compra #${p.compras?.numero}` : `Pedido de lote #${p.pedidos_lote?.numero}`} · {MEDIOS_PAGO[p.medio] ?? p.medio}
              {p.cuotas > 1 ? ` en ${p.cuotas} cuotas` : ''} · {({ transferencia: 'Transferencia', bancard: 'Bancard', pagopar: 'Pagopar' } as Record<string, string>)[p.pasarela] ?? p.pasarela}
              {p.entidades_financieras ? ` · ${p.entidades_financieras.nombre}` : ''}
            </p>
          </div>
          <Etiqueta tono={e.tono}>{e.nombre}</Etiqueta>
        </div>
        <p className="text-sm">{e.ayuda}{p.bloqueo_motivo ? ` Motivo: ${p.bloqueo_motivo}` : ''}</p>
        {p.reembolsado_gs > 0 && <p className="text-sm text-error">Devuelto al comprador: {gs(p.reembolsado_gs)}</p>}
        {p.referencia_externa && <p className="text-[12px] text-carbon-500">Referencia de la procesadora: {p.referencia_externa}</p>}
        <AccionesPago id={p.id} estado={p.estado} />
      </section>

      <section className="tarjeta space-y-3 p-5">
        <h3 className="font-extrabold text-violeta">De quién es cada guaraní</h3>
        <table className="w-full text-sm">
          <tbody>
            {asignaciones.map((a) => (
              <tr key={a.id} className="border-t border-carbon/5">
                <td className="py-2">
                  {CONCEPTOS_FONDOS[a.concepto]?.nombre ?? a.concepto}
                  {a.vendedores ? <span className="text-carbon-500"> · {a.vendedores.alias}</span> : null}
                </td>
                <td>{a.tercero ? <Etiqueta tono="gris">De terceros</Etiqueta> : <Etiqueta tono="violeta">Pasamanos</Etiqueta>}</td>
                <td className={`text-right font-bold ${a.monto_gs < 0 ? 'text-error' : ''}`}>{gs(a.monto_gs)}</td>
              </tr>
            ))}
            <tr className="border-t-2 border-carbon/10">
              <td className="py-2 font-bold">Total</td>
              <td className="text-[12px] text-carbon-500">Terceros {gs(terceros)} · Pasamanos {gs(propios)}</td>
              <td className="text-right font-extrabold text-violeta">{gs(terceros + propios)}</td>
            </tr>
          </tbody>
        </table>
        <p className="text-[12px] text-carbon-500">
          De dónde sale lo de Pasamanos: comisión {gs(d.comision_gs ?? 0)} · margen logístico {gs(d.margen_logistico_gs ?? 0)} · margen de
          abastecimiento {gs(d.margen_abastecimiento_gs ?? 0)}, menos descuentos que haya puesto Pasamanos. Impuestos estimados con el IVA de Costos
          y rentabilidad: lo confirma el contador.
        </p>
      </section>

      <section className="tarjeta space-y-2 p-5">
        <h3 className="font-extrabold text-violeta">Historial</h3>
        <ol className="space-y-2 text-sm">
          {eventos.map((x) => (
            <li key={x.id} className="flex flex-wrap gap-x-2">
              <span className="text-carbon-500">{fechaHora(x.creado_en)}</span>
              <b>{ESTADOS_PAGO[x.estado]?.nombre ?? x.estado}</b>
              {x.monto_gs ? <span>· {gs(x.monto_gs)}</span> : null}
              <span className="text-carbon-500">· {FUENTE[x.fuente] ?? x.fuente}</span>
              {x.nota && <span className="w-full text-[12px] text-carbon-500">{x.nota}</span>}
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
