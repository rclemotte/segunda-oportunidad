import { requerirAdmin } from '@/lib/sesion';
import { gs, fecha } from '@/lib/format';
import { cargarPlanes } from '@/lib/planes';
import { CODIGOS_PLAN } from '@/lib/catalogo';
import { Aviso } from '@/components/ui/Aviso';
import { guardarAporteActivo, guardarOfertasActivas, guardarParametrosPm } from '../actions';

export const dynamic = 'force-dynamic';

const DEFECTO: Record<string, number> = {
  pm_activo: 1, pm_aporte_2_pct: 5, pm_aporte_3_pct: 10, pm_aporte_4_pct: 15, pm_minimo_gs: 150000, pm_tope_pedido_pct: 7,
  pm_margen_min_pct: 5, pm_procesamiento_pct: 0, pm_iva_pct: 10, pm_costos_gs: 2500, pm_presupuesto_mensual_gs: 0,
  pm_presupuesto_semanal_gs: 0, pm_presupuesto_diario_gs: 0, pm_tope_comprador_mes_gs: 0,
  pm_pts_activo: 0, pm_pts_por_mil: 1, pm_pts_valor_gs: 10, pm_pts_vence_meses: 12, pm_pts_tope_pct: 20, pm_pts_presupuesto_mensual_gs: 0,
  pm_cupon_carrito_activo: 0, pm_cupon_carrito_pct: 5, pm_cupon_carrito_dias: 3,
};

const ALERTAS: Record<string, string> = {
  sin_margen: 'Sin margen: la compra no llegaba al margen mínimo y Pasamanos no aportó',
  presupuesto_agotado: 'Presupuesto agotado: Pasamanos no aportó',
};

/** Admin → Promociones (spec §9 y §15): ofertas, aporte de Pasamanos, motor de rentabilidad y presupuesto. */
export default async function PromocionesAdmin() {
  const { supabase } = await requerirAdmin();
  const inicioMes = new Date();
  inicioMes.setDate(1);
  inicioMes.setHours(0, 0, 0, 0);
  const [{ data: ajustes }, { count: aceptadas }, planes, { data: consumos }, { data: alertas }, { data: disponible }] = await Promise.all([
    supabase.from('ajustes').select('clave, valor'),
    supabase.from('ofertas').select('id', { count: 'exact', head: true }).eq('estado', 'aceptada').gt('vence_en', new Date().toISOString()),
    cargarPlanes(supabase),
    supabase.from('promo_consumos').select('monto_gs, estado').gte('creado_en', inicioMes.toISOString()).limit(10000),
    supabase.from('alertas_promocion').select('id, creado_en, tipo, detalle').order('creado_en', { ascending: false }).limit(10),
    supabase.rpc('pm_presupuesto_disponible'),
  ]);
  const a: Record<string, number> = { ...DEFECTO, ...Object.fromEntries((ajustes ?? []).map((x: { clave: string; valor: number }) => [x.clave, Number(x.valor)])) };
  const ofertasActivas = (a.ofertas_activas ?? 1) !== 0;
  const lista = (consumos ?? []) as { monto_gs: number; estado: string }[];
  const confirmado = lista.filter((c) => c.estado === 'confirmado').reduce((s, c) => s + Number(c.monto_gs), 0);
  const reservado = lista.filter((c) => c.estado === 'reservado').reduce((s, c) => s + Number(c.monto_gs), 0);
  const pedidosConAporte = lista.filter((c) => c.estado !== 'liberado').length;
  const libre = Number(disponible ?? 0);
  const mensual = a.pm_presupuesto_mensual_gs;
  const usadoPct = mensual > 0 ? Math.min(100, Math.round(((confirmado + reservado) / mensual) * 100)) : 0;
  const conAporte = (planes as Record<string, { aporte_pasamanos?: boolean }>);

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

  return (
    <div className="space-y-6">
      <section className="tarjeta space-y-4 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold text-violeta">Presupuesto del aporte de Pasamanos</h2>
            <p className="text-sm text-carbon-500">Lo máximo que Pasamanos pone en descuentos. Cuando se agota, el aporte se corta solo y queda solo el descuento del vendedor.</p>
          </div>
          <form action={guardarAporteActivo} className="flex items-center gap-2">
            <input type="hidden" name="activo" value={a.pm_activo ? '0' : '1'} />
            <span className={`chip ${a.pm_activo ? 'chip-activo' : ''}`}>{a.pm_activo ? 'Aporte encendido' : 'Aporte apagado'}</span>
            <button className={a.pm_activo ? 'btn-secundario h-10 px-4' : 'btn-primario h-10 px-4'}>{a.pm_activo ? 'Apagar ya' : 'Encender'}</button>
          </form>
        </div>
        {mensual <= 0 ? (
          <Aviso tipo="info">El presupuesto mensual está en Gs. 0: hoy Pasamanos no aporta descuentos. Cargá un monto abajo para empezar.</Aviso>
        ) : (
          <div>
            <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
              <Dato k="Presupuesto del mes" v={gs(mensual)} />
              <Dato k="Usado (pagos aprobados)" v={gs(confirmado)} />
              <Dato k="Reservado (pagos en revisión)" v={gs(reservado)} />
              <Dato k="Disponible ahora" v={gs(libre)} fuerte />
            </div>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-lavanda">
              <div className="h-full rounded-full bg-violeta" style={{ width: `${usadoPct}%` }} />
            </div>
            <p className="mt-1 text-[12px] text-carbon-500">
              {usadoPct}% usado · {pedidosConAporte} {pedidosConAporte === 1 ? 'pedido' : 'pedidos'} con aporte este mes
            </p>
          </div>
        )}
      </section>

      <form action={guardarParametrosPm} className="space-y-6">
        <section className="tarjeta space-y-4 p-5">
          <h2 className="text-lg font-extrabold text-violeta">Montos del presupuesto</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            {num('pm_presupuesto_mensual_gs', 'Presupuesto mensual', '0 = Pasamanos no aporta', 'Gs.')}
            {num('pm_presupuesto_semanal_gs', 'Tope semanal (opcional)', '0 = sin tope semanal', 'Gs.')}
            {num('pm_presupuesto_diario_gs', 'Tope diario (opcional)', '0 = sin tope diario', 'Gs.')}
            {num('pm_tope_comprador_mes_gs', 'Tope por comprador al mes (opcional)', '0 = sin tope por comprador', 'Gs.')}
          </div>
        </section>

        <section className="tarjeta space-y-4 p-5">
          <h2 className="text-lg font-extrabold text-violeta">Cuánto aporta Pasamanos</h2>
          <p className="text-sm text-carbon-500">
            Pasamanos iguala el descuento del vendedor en cada prenda, hasta estos topes. Ejemplo: si el vendedor da 3% en la 2ª, Pasamanos suma otro 3%; si da 20%,
            Pasamanos suma como máximo el tope de la 2ª.
          </p>
          <div className="grid grid-cols-3 gap-3">
            {num('pm_aporte_2_pct', '2ª prenda', 'tope', '%')}
            {num('pm_aporte_3_pct', '3ª prenda', 'tope', '%')}
            {num('pm_aporte_4_pct', '4ª y siguientes', 'tope', '%')}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {num('pm_minimo_gs', 'Compra mínima en la tienda', 'Precios vigentes de las prendas participantes, sin envío. Si el vendedor pide más, vale el suyo.', 'Gs.')}
            {num('pm_tope_pedido_pct', 'Aporte máximo por pedido', '% del subtotal de la tienda', '%')}
          </div>
          <div>
            <p className="etiqueta-campo">Planes que reciben el aporte</p>
            <div className="flex flex-wrap gap-3">
              {CODIGOS_PLAN.filter((c) => c !== 'business').map((c) => (
                <label key={c} className="flex items-center gap-2 rounded-2xl border border-carbon/10 px-3 py-2 text-sm">
                  <input type="checkbox" name={`plan_${c}`} defaultChecked={!!conAporte[c]?.aporte_pasamanos} className="h-4 w-4 accent-violeta" />
                  {planes[c].nombre} ({planes[c].comision_pct}%)
                </label>
              ))}
            </div>
            <p className="mt-1 text-[11px] text-carbon-500">Los planes pagos ya tienen la comisión rebajada: por defecto solo Ocasional. Las Tiendas Fundadoras siguen la regla de su plan.</p>
          </div>
        </section>

        <section className="tarjeta space-y-4 p-5">
          <h2 className="text-lg font-extrabold text-violeta">Protección de rentabilidad</h2>
          <p className="text-sm text-carbon-500">
            Antes de cada aporte se calcula: comisión sin IVA − costo de cobro − costos del pedido − margen mínimo. Si no alcanza, Pasamanos aporta menos o nada
            (y queda una alerta). El descuento del vendedor nunca cambia. La comisión siempre se calcula antes del aporte de Pasamanos: el vendedor cobra lo mismo.
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            {num('pm_margen_min_pct', 'Margen mínimo de contribución', '% del subtotal de la tienda', '%')}
            {num('pm_procesamiento_pct', 'Costo de cobro', '0 con transferencia; subilo cuando haya Pagopar', '%')}
            {num('pm_iva_pct', 'IVA incluido en la comisión', '', '%')}
            {num('pm_costos_gs', 'Otros costos por pedido', 'Fijo por pedido', 'Gs.')}
          </div>
          <p className="text-[12px] text-carbon-500">
            Comisiones de cada plan: {CODIGOS_PLAN.filter((c) => c !== 'business').map((c) => `${planes[c].nombre} ${planes[c].comision_pct}%`).join(' · ')} (se cambian en Planes).
          </p>
        </section>

        <section className="tarjeta space-y-4 p-5">
          <h2 className="text-lg font-extrabold text-violeta">Puntos de Pasamanos Club</h2>
          <p className="text-sm text-carbon-500">
            El comprador gana puntos cuando recibe su pedido y los usa como descuento en la próxima compra. Los paga Pasamanos: pasan por el motor de
            rentabilidad, no se suman a otro descuento de Pasamanos y se cortan cuando se agota su presupuesto.
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            {encendido('pm_pts_activo', 'Puntos', 'Apagado: no se ganan ni se usan')}
            {num('pm_pts_presupuesto_mensual_gs', 'Presupuesto mensual para canjes', '0 = no se pueden usar puntos', 'Gs.')}
            {num('pm_pts_por_mil', 'Puntos por cada Gs. 1.000', 'pagados en prendas, sin envío', 'pts')}
            {num('pm_pts_valor_gs', 'Valor de un punto', 'en guaraníes', 'Gs.')}
            {num('pm_pts_vence_meses', 'Vencen a los', 'desde que se ganan', 'meses')}
            {num('pm_pts_tope_pct', 'Máximo a pagar con puntos', '% de la compra', '%')}
          </div>
        </section>

        <section className="tarjeta space-y-4 p-5">
          <h2 className="text-lg font-extrabold text-violeta">Automatización</h2>
          <p className="text-sm text-carbon-500">
            Cupón para carritos abandonados: cuando alguien vuelve a un carrito que dejó, le aparece un cupón personal (uno cada 30 días). También se agrega al
            mensaje de WhatsApp en Admin → Carritos. Lo paga Pasamanos y usa el presupuesto del aporte. La liquidación automática la activa cada tienda.
          </p>
          <div className="grid gap-4 sm:grid-cols-3">
            {encendido('pm_cupon_carrito_activo', 'Cupón por carrito abandonado', 'Apagado hasta que haya presupuesto')}
            {num('pm_cupon_carrito_pct', 'Descuento del cupón', '', '%')}
            {num('pm_cupon_carrito_dias', 'Vale por', 'desde que se crea', 'días')}
          </div>
        </section>

        <button className="btn-primario w-full">Guardar parámetros</button>
      </form>

      <section className="tarjeta space-y-3 p-5">
        <h2 className="text-lg font-extrabold text-violeta">Ofertas de precio</h2>
        <p className="text-sm text-carbon-500">
          Con las ofertas apagadas no aparece el botón “Hacer una oferta” y nadie puede negociar precios. Al apagarlas se cancelan las ofertas que esperaban
          respuesta; las ya aceptadas se respetan hasta que vencen{aceptadas ? ` (hoy hay ${aceptadas})` : ''}.
        </p>
        <form action={guardarOfertasActivas} className="flex flex-wrap items-center gap-3">
          <input type="hidden" name="activas" value={ofertasActivas ? '0' : '1'} />
          <span className={`chip ${ofertasActivas ? 'chip-activo' : ''}`}>{ofertasActivas ? 'Encendidas' : 'Apagadas'}</span>
          <button className={ofertasActivas ? 'btn-secundario h-11 px-5' : 'btn-primario h-11 px-5'}>{ofertasActivas ? 'Apagar ofertas' : 'Encender ofertas'}</button>
        </form>
      </section>

      <section className="tarjeta space-y-2 p-5">
        <h2 className="text-lg font-extrabold text-violeta">Alertas</h2>
        {!(alertas ?? []).length ? (
          <p className="text-sm text-carbon-500">Sin alertas.</p>
        ) : (
          <ul className="divide-y divide-carbon/5 text-sm">
            {(alertas as { id: string; creado_en: string; tipo: string; detalle: { subtotal_gs?: number } }[]).map((x) => (
              <li key={x.id} className="flex justify-between gap-3 py-2">
                <span>{ALERTAS[x.tipo] ?? x.tipo}{x.detalle?.subtotal_gs ? ` · compra de ${gs(x.detalle.subtotal_gs)}` : ''}</span>
                <span className="shrink-0 text-carbon-500">{fecha(x.creado_en)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function Dato({ k, v, fuerte = false }: { k: string; v: string; fuerte?: boolean }) {
  return (
    <div className="rounded-2xl bg-fondo p-3">
      <p className="text-[11px] text-carbon-500">{k}</p>
      <p className={`font-extrabold ${fuerte ? 'text-violeta' : 'text-carbon'}`}>{v}</p>
    </div>
  );
}
