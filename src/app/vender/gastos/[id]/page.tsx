import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChevronRight, Paperclip, Repeat } from 'lucide-react';
import { sesionCompras } from '@/lib/compras';
import { CAMPOS_GASTO, debeGasto, diasHasta, nombreCategoriaGasto, nombreMes, nombreRepeticion, type DetalleSueldo, type Gasto } from '@/lib/gastos';
import { fecha, fechaHora, gs } from '@/lib/format';
import { cuandoVence, diaMes, nombreMedio } from '@/lib/ventaLocal';
import { Aviso } from '@/components/ui/Aviso';
import { Titulo } from '@/components/ui/Titulo';
import { BotonConfirmar, RegistrarPago } from '@/components/vendedor/Pagos';
import { anularGasto, anularPagoGasto, dejarDeRepetir, pagarGasto } from '../actions';
import { AjustarSueldo, EditarGasto } from './EditarGasto';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Gasto' };

type Detalle = Gasto & {
  nota: string; comprobante: string | null; sueldo: DetalleSueldo | null;
  gastos_recurrentes: { id: string; cada_meses: number; proximo: string; activo: boolean } | null;
  gastos_tienda_pagos: { id: string; monto_gs: number; medio_pago: string; turno_id: string | null; anulado_en: string | null; creado_en: string }[];
};

export default async function VerGasto({ params }: { params: { id: string } }) {
  const { supabase, user } = await sesionCompras('/vender/gastos');
  const [{ data }, { data: turno }] = await Promise.all([
    supabase
      .from('gastos_tienda')
      .select(`${CAMPOS_GASTO}, nota, comprobante, sueldo, gastos_recurrentes(id, cada_meses, proximo, activo), gastos_tienda_pagos(id, monto_gs, medio_pago, turno_id, anulado_en, creado_en)`)
      .eq('id', params.id).eq('vendedor_id', user.id).maybeSingle(),
    supabase.from('caja_turnos').select('id').eq('vendedor_id', user.id).is('cerrada_en', null).maybeSingle(),
  ]);
  if (!data) notFound();
  const g = data as unknown as Detalle;
  const { data: archivo } = g.comprobante ? await supabase.storage.from('gastos').createSignedUrl(g.comprobante, 600) : { data: null };
  const debe = debeGasto(g);
  const dias = g.vence_el ? diasHasta(g.vence_el) : null;
  const rec = g.gastos_recurrentes?.activo ? g.gastos_recurrentes : null;
  const pagos = [...g.gastos_tienda_pagos].sort((a, b) => a.creado_en.localeCompare(b.creado_en));
  const lineas: [string, number][] = g.sueldo
    ? ([['Sueldo', g.sueldo.sueldo], ['Comisiones por ventas', g.sueldo.comision], ['Extras', g.sueldo.extra], ['Descuentos', -g.sueldo.descuento]] as [string, number][]).filter(([t, v]) => v || t === 'Sueldo')
    : [];

  return (
    <div className="contenedor max-w-lg pt-4 md:pt-8">
      <Titulo titulo={g.concepto} subtitulo={g.sueldo ? nombreMes(g.fecha) : `${nombreCategoriaGasto(g.categoria)} · ${fecha(g.fecha)}`} volver={g.empleado_id ? `/vender/empleados/${g.empleado_id}` : '/vender/gastos'} />
      {g.anulado_en && <div className="mb-4"><Aviso tipo="error">Anulado el {fechaHora(g.anulado_en)}. No cuenta en tus finanzas.</Aviso></div>}
      <section className="tarjeta p-4" aria-label="Pago">
        <dl className="space-y-1.5 text-[14px]">
          {lineas.map(([t, v]) => <div key={t} className="flex justify-between"><dt className="text-carbon-500">{t}</dt><dd>{v < 0 && '−'}{gs(Math.abs(v))}</dd></div>)}
          <div className={`flex justify-between ${lineas.length ? 'border-t border-violeta-100 pt-1.5' : ''}`}><dt className="text-carbon-500">Total</dt><dd className="font-bold">{gs(g.monto_gs)}</dd></div>
          {!g.anulado_en && <div className="flex justify-between"><dt className="text-carbon-500">Pagado</dt><dd className="font-bold">{gs(g.pagado_gs)}</dd></div>}
          {debe > 0 && <div className="flex items-baseline justify-between text-[17px]"><dt className="font-bold">Falta pagar</dt><dd className="font-extrabold text-violeta">{gs(debe)}</dd></div>}
        </dl>
        {debe > 0 && dias !== null && <p className={`mt-1 text-right text-[12.5px] font-bold ${dias < 0 ? 'text-error' : dias <= 3 ? 'text-alerta' : 'text-carbon-500'}`}>{cuandoVence(dias)} ({diaMes(g.vence_el!)})</p>}
        {!g.anulado_en && (
          <div className="mt-3 space-y-2">
            {debe > 0 && <RegistrarPago titulo={g.sueldo ? 'Pagar sueldo o adelanto' : 'Pagar gasto'} debe={debe} cajaAbierta={!!turno} pagar={pagarGasto.bind(null, g.id)} />}
            {g.sueldo ? <AjustarSueldo id={g.id} sueldo={g.sueldo} nota={g.nota} /> : <EditarGasto id={g.id} usuarioId={user.id} datos={{ concepto: g.concepto, monto: g.monto_gs, fecha: g.fecha, vence: g.vence_el ?? g.fecha, comprobante: g.comprobante, nota: g.nota }} />}
          </div>
        )}
        {g.nota && <p className="mt-3 text-[13px] text-carbon-500">{g.nota}</p>}
      </section>

      {archivo && (
        <a href={archivo.signedUrl} target="_blank" rel="noreferrer" className="tarjeta mt-3 flex min-h-[52px] items-center gap-3 px-4 text-[14px] font-bold text-violeta"><Paperclip className="h-5 w-5" aria-hidden /> <span className="flex-1">Ver comprobante</span><ChevronRight className="h-4 w-4" aria-hidden /></a>
      )}
      {rec && (
        <div className="tarjeta mt-3 flex items-center gap-3 px-4 py-2.5">
          <Repeat className="h-5 w-5 shrink-0 text-violeta" aria-hidden />
          <span className="min-w-0 flex-1 text-[13.5px]"><b className="block">{nombreRepeticion(rec.cada_meses)}</b><span className="text-[12px] text-carbon-500">El próximo vence el {diaMes(rec.proximo)}</span></span>
          <BotonConfirmar chico pregunta="¿Dejar de cargarlo solo? Los que ya están cargados no cambian." accion={dejarDeRepetir.bind(null, rec.id)}>No repetir más</BotonConfirmar>
        </div>
      )}

      {pagos.length > 0 && (
        <section className="tarjeta mt-4 p-4" aria-labelledby="pagos">
          <h2 id="pagos" className="text-[16px] font-extrabold text-tinta">Pagos</h2>
          <ul className="mt-1 divide-y divide-violeta-100">
            {pagos.map((p) => (
              <li key={p.id} className={`flex items-center gap-3 py-2.5 text-[13.5px] ${p.anulado_en ? 'opacity-50' : ''}`}>
                <span className="min-w-0 flex-1"><b className="block">{nombreMedio(p.medio_pago)}{p.anulado_en && ' (anulado)'}</b><span className="block text-[12px] text-carbon-500">{fechaHora(p.creado_en)}{p.turno_id && ' · salió de la caja'}</span></span>
                <b className={p.anulado_en ? 'line-through' : ''}>{gs(p.monto_gs)}</b>
                {!p.anulado_en && !g.anulado_en && <BotonConfirmar chico pregunta={`¿Anular el pago de ${gs(p.monto_gs)}? Vuelve a quedar por pagar.`} accion={anularPagoGasto.bind(null, p.id)}>Anular</BotonConfirmar>}
              </li>
            ))}
          </ul>
        </section>
      )}
      {!g.anulado_en && (
        <div className="mt-4"><BotonConfirmar volver={g.empleado_id ? `/vender/empleados/${g.empleado_id}` : '/vender/gastos'} pregunta={`¿Anular "${g.concepto}"? Deja de contar en tus finanzas${g.pagado_gs ? ' y se anulan sus pagos' : ''}.`} accion={anularGasto.bind(null, g.id)}>{g.sueldo ? 'Anular el sueldo de este mes' : 'Anular gasto'}</BotonConfirmar></div>
      )}
      {g.empleado_id && <Link href="/vender/gastos" className="btn mt-1 w-full text-violeta">Ver todos los gastos</Link>}
    </div>
  );
}
