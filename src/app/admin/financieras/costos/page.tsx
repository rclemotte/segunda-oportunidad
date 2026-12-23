import { requerirAdmin } from '@/lib/sesion';
import { gs } from '@/lib/format';
import { Aviso } from '@/components/ui/Aviso';
import { guardarCostoEnvio, guardarCostos } from '../actions';
import { Calculadora } from './Calculadora';

export const dynamic = 'force-dynamic';

type Tarifa = { codigo: string; nombre: string; precio_gs: number; costo_gs: number | null; activo: boolean; precio_variable?: boolean };
type Rent = { costo_gs: number; precio_gs: number; diferencia_gs: number; cobro_gs: number; iva_gs: number; contribucion_gs: number; objetivo_gs: number; llega: boolean; precio_sugerido_gs: number };

const CAMPOS: [string, string, number][] = [
  ['fin_cobro_tarjeta_pct', 'Tarjeta de crédito (%)', 4],
  ['fin_cobro_debito_pct', 'Tarjeta de débito (%)', 4],
  ['fin_cobro_qr_pct', 'Pago con QR (%)', 4],
  ['fin_cobro_transferencia_pct', 'Transferencia (%)', 0],
  ['fin_envio_margen_obj_gs', 'Ganancia objetivo por envío (Gs.)', 5000],
  ['fin_reserva_pct', 'Reserva de contingencias sobre lo cobrado (%)', 1],
];

/** Admin → Entidades financieras → Costos y rentabilidad (0055) */
export default async function Costos() {
  const { supabase } = await requerirAdmin();
  const [{ data: aj }, { data: tar, error }] = await Promise.all([
    supabase.from('ajustes').select('clave, valor').in('clave', [...CAMPOS.map((c) => c[0]), 'pm_iva_pct', 'pm_costos_gs', 'pm_margen_min_pct']),
    supabase.from('tarifas_envio').select('codigo, nombre, precio_gs, costo_gs, activo, precio_variable').order('orden'),
  ]);
  if (error) return <Aviso tipo="alerta">Falta correr la migración 0055 en Supabase. ({error.message})</Aviso>;
  const val = new Map(((aj ?? []) as { clave: string; valor: number }[]).map((a) => [a.clave, Number(a.valor)]));
  const tarifas = ((tar ?? []) as Tarifa[]).filter((t) => !t.precio_variable);
  const rent = await Promise.all(
    tarifas.map(async (t) => {
      const costo = t.costo_gs ?? t.precio_gs;
      const [a, b] = await Promise.all([
        supabase.rpc('rentabilidad_envio', { p_costo_gs: costo, p_precio_gs: t.precio_gs, p_medio: 'transferencia' }),
        supabase.rpc('rentabilidad_envio', { p_costo_gs: costo, p_precio_gs: t.precio_gs, p_medio: 'credito' }),
      ]);
      return { transf: a.data as Rent | null, tarjeta: b.data as Rent | null };
    }),
  );

  return (
    <div className="space-y-6">
      <form action={guardarCostos} className="tarjeta space-y-4 p-5">
        <h2 className="text-lg font-extrabold text-tinta">Costo de cobro por medio de pago</h2>
        <p className="text-sm text-carbon-500">
          Hoy solo se cobra por transferencia. Los porcentajes de tarjeta y QR se usan en las simulaciones y se van a aplicar cuando haya pasarela. Cambialos cuando
          tengas el número real de Bancard.
        </p>
        <div className="grid gap-4 sm:grid-cols-3">
          {CAMPOS.map(([k, n, d]) => (
            <label key={k} className="block">
              <span className="etiqueta-campo">{n}</span>
              <input name={k} inputMode="decimal" defaultValue={val.get(k) ?? d} className="campo" />
            </label>
          ))}
        </div>
        <p className="text-[12px] text-carbon-500">
          Otros parámetros que ya existían: IVA {val.get('pm_iva_pct') ?? 10}% · costos variables {gs(val.get('pm_costos_gs') ?? 2500)} por pedido · margen mínimo{' '}
          {val.get('pm_margen_min_pct') ?? 5}% (se cambian en Admin → Promociones).
        </p>
        <button className="btn-primario">Guardar costos</button>
      </form>

      <section className="tarjeta space-y-3 p-5">
        <h2 className="text-lg font-extrabold text-tinta">Ganancia real de cada envío</h2>
        <p className="text-sm text-carbon-500">
          No es solo &quot;lo que cobramos menos lo que cobra la transportadora&quot;: también se resta el costo de cobro y el IVA incluido en la diferencia. Cargá el costo real
          de cada envío. Si lo dejás vacío, se toma igual al precio.
        </p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-sm">
            <thead>
              <tr className="text-left text-[12px] text-carbon-500">
                <th className="py-1 font-semibold">Envío</th>
                <th className="py-1 font-semibold">Cobrado</th>
                <th className="py-1 font-semibold">Costo real</th>
                <th className="py-1 text-right font-semibold">Ganancia con transferencia</th>
                <th className="py-1 text-right font-semibold">Ganancia con tarjeta</th>
                <th className="py-1 text-right font-semibold">Precio para llegar al objetivo</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-carbon/5">
              {tarifas.map((t, i) => {
                const { transf, tarjeta } = rent[i];
                return (
                  <tr key={t.codigo} className={t.activo ? '' : 'opacity-60'}>
                    <td className="py-2 font-bold">{t.nombre}</td>
                    <td className="py-2">{gs(t.precio_gs)}</td>
                    <td className="py-2">
                      <form action={guardarCostoEnvio} className="flex items-center gap-2">
                        <input type="hidden" name="codigo" value={t.codigo} />
                        <input name="costo_gs" inputMode="numeric" defaultValue={t.costo_gs ?? ''} placeholder={String(t.precio_gs)} className="campo w-28 py-1.5" />
                        <button className="chip">Guardar</button>
                      </form>
                    </td>
                    <td className="py-2 text-right">
                      <Ganancia r={transf} />
                    </td>
                    <td className="py-2 text-right">
                      <Ganancia r={tarjeta} />
                    </td>
                    <td className="py-2 text-right text-[12px]">
                      transf. {gs(transf?.precio_sugerido_gs)}
                      <br />
                      tarjeta {gs(tarjeta?.precio_sugerido_gs)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="text-[12px] text-carbon-500">
          Ejemplo de la spec: costo Gs. 35.000, cobrado Gs. 40.000 con tarjeta → diferencia Gs. 5.000 − cobro 4% Gs. 1.600 − IVA Gs. 455 = Gs. 2.945. El precio de la transportadora
          está pendiente de negociación: esta tabla no cambia ningún precio.
        </p>
      </section>

      <Calculadora comisionDefecto={10} />
    </div>
  );
}

function Ganancia({ r }: { r: Rent | null }) {
  if (!r) return <span className="text-carbon-500">—</span>;
  return (
    <span className={r.llega ? 'font-bold text-ok' : r.contribucion_gs < 0 ? 'font-bold text-error' : 'font-bold text-alerta'}>
      {gs(r.contribucion_gs)}
      <span className="block text-[11px] font-normal text-carbon-500">
        dif. {gs(r.diferencia_gs)} · cobro {gs(r.cobro_gs)} · IVA {gs(r.iva_gs)}
      </span>
    </span>
  );
}
