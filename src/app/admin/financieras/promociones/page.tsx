import Link from 'next/link';
import { requerirAdmin } from '@/lib/sesion';
import { fecha, gs } from '@/lib/format';
import { Aviso } from '@/components/ui/Aviso';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { ESTADOS_PROMO, MODALIDADES, TIPOS_PROMO, titularBeneficio } from '@/lib/financieras';
import { cuotasVisibles } from '../actions';
import { CambiarEstado } from './CambiarEstado';

export const dynamic = 'force-dynamic';

type Promo = {
  id: string; nombre: string; tipo: string; estado: string; descuento_pct: number; reintegro_pct: number; monto_fijo_gs: number; cuotas: number[];
  desde: string; hasta: string | null; modalidades: string[]; presupuesto_gs: number | null; usado_gs: number; operaciones: number;
  autorizacion_comercial: boolean; compatibilidad_tecnica: boolean; financia_entidad_pct: number; financia_tienda_pct: number;
  abierta_tiendas?: boolean; tiendas?: string[];
  financia_pasamanos_pct: number; financia_otro_pct: number; financia_otro_nombre: string;
  entidades_financieras: { nombre: string; estado: string } | null;
};

/** Admin → Promociones bancarias (0053). Solo se publican con autorización comercial y compatibilidad técnica. */
export default async function PromosBancariasAdmin({ searchParams }: { searchParams: { ver?: string } }) {
  const { supabase } = await requerirAdmin();
  const ver = searchParams.ver ?? 'vigentes';
  let q = supabase.from('promociones_bancarias').select('*, entidades_financieras(nombre, estado)').order('creado_en', { ascending: false }).limit(300);
  if (ver === 'vigentes') q = q.in('estado', ['borrador', 'aprobada', 'publicada', 'pausada']);
  else q = q.eq('estado', 'finalizada');
  const [{ data, error }, { data: aj }] = await Promise.all([q, supabase.from('ajustes').select('valor').eq('clave', 'fin_cuotas_visibles').maybeSingle()]);
  if (error) return <Aviso tipo="alerta">Falta correr la migración 0053 en Supabase. ({error.message})</Aviso>;
  const promos = (data ?? []) as Promo[];
  const cuotasOn = Number(aj?.valor ?? 0) === 1;
  const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Asuncion' });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav className="flex gap-2">
          {[['vigentes', 'En curso y borradores'], ['finalizadas', 'Finalizadas']].map(([k, t]) => (
            <a key={k} href={`/admin/financieras/promociones?ver=${k}`} className={`chip ${ver === k ? 'chip-activo' : ''}`}>{t}</a>
          ))}
        </nav>
        <Link href="/admin/financieras/promociones/nueva" className="btn-primario">+ Nueva promoción</Link>
      </div>

      <Aviso tipo="info">
        Por ahora se cobra solo por transferencia. Una promoción que pide tarjeta, QR o cuotas no se puede usar todavía: no marques
        &quot;Compatibilidad técnica confirmada&quot; hasta que la pasarela de pagos esté funcionando. En esta etapa las promociones se muestran en la
        página Beneficios y en las prendas, pero todavía no se descuentan del cobro.
      </Aviso>

      <form action={cuotasVisibles} className="tarjeta flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
        <div>
          <p className="font-bold">Cuotas al público: {cuotasOn ? 'visibles' : 'ocultas'}</p>
          <p className="text-[12px] text-carbon-500">Mientras estén ocultas, las promociones de cuotas no aparecen en la página Beneficios ni en las prendas.</p>
        </div>
        <input type="hidden" name="valor" value={cuotasOn ? '0' : '1'} />
        <button className={`chip ${cuotasOn ? 'chip-activo' : ''}`}>{cuotasOn ? 'Ocultar cuotas' : 'Mostrar cuotas'}</button>
      </form>

      <section className="tarjeta overflow-x-auto p-5">
        {!promos.length ? (
          <p className="text-sm text-carbon-500">No hay promociones acá todavía.</p>
        ) : (
          <table className="w-full min-w-[860px] text-sm">
            <thead>
              <tr className="text-left text-[12px] text-carbon-500">
                <th className="py-1 font-semibold">Promoción</th>
                <th className="py-1 font-semibold">Beneficio</th>
                <th className="py-1 font-semibold">Vigencia</th>
                <th className="py-1 font-semibold">Lo paga</th>
                <th className="py-1 font-semibold">Controles</th>
                <th className="py-1 font-semibold">Estado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-carbon/5">
              {promos.map((p) => {
                const est = ESTADOS_PROMO[p.estado];
                const vencida = !!p.hasta && p.hasta < hoy;
                const paga = [
                  p.financia_entidad_pct > 0 ? `${p.entidades_financieras?.nombre} ${p.financia_entidad_pct}%` : '',
                  p.financia_tienda_pct > 0 ? `Tienda ${p.financia_tienda_pct}%` : '',
                  p.financia_pasamanos_pct > 0 ? `Pasamanos ${p.financia_pasamanos_pct}%` : '',
                  p.financia_otro_pct > 0 ? `${p.financia_otro_nombre} ${p.financia_otro_pct}%` : '',
                ].filter(Boolean);
                return (
                  <tr key={p.id} className="align-top">
                    <td className="py-2.5 pr-3">
                      <Link href={`/admin/financieras/promociones/${p.id}`} className="font-extrabold text-violeta hover:underline">{p.nombre}</Link>
                      <p className="text-[12px] text-carbon-500">{p.entidades_financieras?.nombre} · {TIPOS_PROMO[p.tipo]}</p>
                      <p className="text-[11px] text-carbon-500">{p.modalidades.map((m) => MODALIDADES[m]).join(', ')}</p>
                      {p.abierta_tiendas && <p className="text-[11px] font-bold text-violeta">Tiendas que se suman: {p.tiendas?.length ?? 0}</p>}
                    </td>
                    <td className="py-2.5 pr-3">
                      {titularBeneficio(p)}
                      {p.presupuesto_gs && <p className="text-[11px] text-carbon-500">Usado {gs(p.usado_gs)} de {gs(p.presupuesto_gs)}</p>}
                    </td>
                    <td className="py-2.5 pr-3 text-[12px]">
                      {fecha(p.desde)} → {p.hasta ? fecha(p.hasta) : 'sin fecha de fin'}
                      {vencida && <span className="block font-bold text-error">Vencida</span>}
                    </td>
                    <td className="py-2.5 pr-3 text-[12px]">{paga.join(' · ')}</td>
                    <td className="py-2.5 pr-3 text-[12px]">
                      <span className={p.autorizacion_comercial ? 'text-ok' : 'text-carbon-500'}>{p.autorizacion_comercial ? '✓' : '○'} Autorización comercial</span>
                      <br />
                      <span className={p.compatibilidad_tecnica ? 'text-ok' : 'text-carbon-500'}>{p.compatibilidad_tecnica ? '✓' : '○'} Compatibilidad técnica</span>
                    </td>
                    <td className="space-y-1.5 py-2.5">
                      <Etiqueta tono={est.tono}>{est.nombre}</Etiqueta>
                      {p.entidades_financieras?.estado === 'suspendida' && <p className="text-[11px] font-bold text-error">Entidad suspendida</p>}
                      <CambiarEstado id={p.id} estado={p.estado} puedePublicar={p.autorizacion_comercial && p.compatibilidad_tecnica && !vencida && p.entidades_financieras?.estado !== 'suspendida'} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
