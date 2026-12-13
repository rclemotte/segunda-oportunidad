import type { ReactNode } from 'react';

/** Valores por defecto de los parámetros pm_* (motor de rentabilidad, 0034–0036) */
export const DEFECTO: Record<string, number> = {
  pm_activo: 1,
  pm_aporte_2_pct: 5,
  pm_aporte_3_pct: 10,
  pm_aporte_4_pct: 15,
  pm_minimo_gs: 150000,
  pm_tope_pedido_pct: 7,
  pm_margen_min_pct: 5,
  pm_procesamiento_pct: 0,
  pm_iva_pct: 10,
  pm_costos_gs: 2500,
  pm_presupuesto_mensual_gs: 0,
  pm_presupuesto_semanal_gs: 0,
  pm_presupuesto_diario_gs: 0,
  pm_tope_comprador_mes_gs: 0,
  pm_pts_activo: 0,
  pm_pts_por_mil: 1,
  pm_pts_valor_gs: 10,
  pm_pts_vence_meses: 12,
  pm_pts_tope_pct: 20,
  pm_pts_presupuesto_mensual_gs: 0,
  pm_cupon_carrito_activo: 0,
  pm_cupon_carrito_pct: 5,
  pm_cupon_carrito_dias: 3,
};

export function valoresPm(ajustes: { clave: string; valor: number }[] | null): Record<string, number> {
  return { ...DEFECTO, ...Object.fromEntries((ajustes ?? []).map((x) => [x.clave, Number(x.valor)])) };
}

/** Campos de formulario para los parámetros pm_* (se usan en Promociones y en Club → Puntos) */
export function campos(a: Record<string, number>): {
  num: (clave: string, label: string, ayuda: string, sufijo: string) => ReactNode;
  encendido: (clave: string, label: string, ayuda: string) => ReactNode;
} {
  const encendido = (clave: string, label: string, ayuda: string) => (
    <label className="block">
      <span className="etiqueta-campo">{label}</span>
      <select name={clave} className="campo" defaultValue={String(a[clave] ? 1 : 0)}>
        <option value="0">Apagado</option>
        <option value="1">Encendido</option>
      </select>
      <span className="mt-1 block text-[11px] text-carbon-500">{ayuda}</span>
    </label>
  );
  const num = (clave: string, label: string, ayuda: string, sufijo: '%' | 'Gs.' | string) => (
    <label className="block">
      <span className="etiqueta-campo">{label}</span>
      <div className="relative">
        {sufijo === 'Gs.' && <span className="absolute left-4 top-1/2 -translate-y-1/2 text-sm font-bold text-carbon-500">Gs.</span>}
        <input
          name={clave}
          className={`campo ${sufijo === 'Gs.' ? 'pl-12' : sufijo === '%' ? 'pr-8' : 'pr-16'}`}
          inputMode="decimal"
          defaultValue={sufijo === 'Gs.' ? a[clave].toLocaleString('es-PY').replace(/,/g, '.') : String(a[clave])}
        />
        {sufijo !== 'Gs.' && <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-carbon-500">{sufijo}</span>}
      </div>
      <span className="mt-1 block text-[11px] text-carbon-500">{ayuda}</span>
    </label>
  );
  return { num, encendido };
}
