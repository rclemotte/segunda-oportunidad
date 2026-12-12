import { requerirAdmin } from '@/lib/sesion';
import { gs } from '@/lib/format';
import { PARAMS_PRECIO_LOTES, type Cotizacion } from '@/lib/lotes';
import { guardarPreciosLotes } from '../actions';

export const dynamic = 'force-dynamic';

export default async function PreciosLotes() {
  const { supabase } = await requerirAdmin();
  const claves = [...PARAMS_PRECIO_LOTES.map((p) => p.clave), 'pm_iva_pct', 'pm_procesamiento_pct'];
  const [{ data: aj }, { data: e1 }, { data: e2 }, { data: e3 }] = await Promise.all([
    supabase.from('ajustes').select('clave, valor').in('clave', claves),
    supabase.rpc('lote_cotizar', { p_neto_gs: 200000, p_unidades: 10, p_modalidad: 'microlote', p_preparacion_gs: 0 }),
    supabase.rpc('lote_cotizar', { p_neto_gs: 600000, p_unidades: 30, p_modalidad: 'colectiva', p_preparacion_gs: 0 }),
    supabase.rpc('lote_cotizar', { p_neto_gs: 10000000, p_unidades: 500, p_modalidad: 'completo', p_preparacion_gs: 0 }),
  ]);
  const valor = new Map((aj ?? []).map((a) => [a.clave as string, Number(a.valor)]));
  const ejemplos = [
    ['10 prendas de Gs 20.000 (microlote)', e1],
    ['30 prendas de Gs 20.000 (colectiva)', e2],
    ['500 prendas de Gs 20.000 (lote completo)', e3],
  ] as const;

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <form action={guardarPreciosLotes} className="tarjeta space-y-3 p-5 text-sm">
        <h2 className="text-lg font-extrabold text-violeta">Cálculo del precio comercial</h2>
        <p className="text-carbon-500">
          Precio = lo que pide el proveedor + preparación + contribución de Pasamanos (recargo, con un mínimo por pedido) + IVA del servicio + costos por pedido,
          dividido por (1 − costo de cobro − reserva). Los montos fijos son por pedido y se reparten entre sus unidades.
        </p>
        {PARAMS_PRECIO_LOTES.map((p) => (
          <label key={p.clave} className="flex items-center justify-between gap-3">
            <span>{p.nombre}</span>
            <span className="flex items-center gap-1">
              <input name={p.clave} className="campo h-10 w-32 text-right" inputMode="decimal" defaultValue={String(valor.get(p.clave) ?? p.defecto).replace('.', ',')} />
              <span className="w-6 text-carbon-500">{p.unidad}</span>
            </span>
          </label>
        ))}
        <p className="text-[12px] text-carbon-500">
          También usa el IVA ({valor.get('pm_iva_pct') ?? 10}%) y el costo de cobro ({valor.get('pm_procesamiento_pct') ?? 0}%) de Admin → Promociones.
        </p>
        <button className="btn-primario h-11 px-5">Guardar</button>
      </form>
      <section className="tarjeta space-y-3 p-5 text-sm">
        <h2 className="text-lg font-extrabold text-violeta">Ejemplos con los valores guardados</h2>
        {ejemplos.map(([t, c]) => {
          const x = c as Cotizacion | null;
          if (!x) return null;
          return (
            <div key={t} className="rounded-2xl bg-fondo p-3">
              <p className="font-bold">{t}</p>
              <p className="text-carbon-500">
                Proveedor recibe {gs(x.neto_gs)} · comprador paga <b className="text-violeta">{gs(x.total_gs)}</b> ({gs(x.por_unidad_gs)} c/u) · Pasamanos {gs(x.contribucion_gs)}
                {x.contribucion_pct != null ? ` (${String(x.contribucion_pct).replace('.', ',')}%)` : ''}
              </p>
            </div>
          );
        })}
      </section>
    </div>
  );
}
