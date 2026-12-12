import { gs } from '@/lib/format';

/** Resultado de public.liquidacion_detalle() (0045) */
export type Liquidacion = {
  precio_publicado: number;
  descuento_propio: number;
  multiplica: number;
  club: number;
  cupon_tienda: number;
  vendiste: number;
  comision_pct: number;
  comision: number;
  envio_club: number;
  /** Puntos que regaló la tienda (0046), 1 punto = Gs. 1 */
  cashback?: number;
  /** Puntos de tu campaña de invitaciones (0047) */
  referidos?: number;
  para_vos: number;
  aporte_pasamanos: number;
  cupon_pasamanos: number;
  puntos: number;
  envio_cobrado: number;
};

/** Liquidación desglosada de una venta: de precio publicado a lo que cobra la tienda */
export function DetalleLiquidacion({ l }: { l: Liquidacion }) {
  const n = (x: unknown) => Number(x) || 0;
  const fila = (t: string, v: number, signo = '−') =>
    v > 0 ? (
      <div className="flex justify-between text-carbon-500">
        <dt>{t}</dt>
        <dd>
          {signo}
          {gs(v)}
        </dd>
      </div>
    ) : null;
  const deOtros = n(l.aporte_pasamanos) + n(l.cupon_pasamanos) + n(l.puntos);
  return (
    <section className="tarjeta mt-4 p-4 text-sm">
      <h2 className="mb-2 font-extrabold text-violeta">Liquidación de esta venta</h2>
      <dl className="space-y-1">
        <div className="flex justify-between text-carbon-500">
          <dt>Precio publicado</dt>
          <dd>{gs(n(l.precio_publicado))}</dd>
        </div>
        {fila('Tu descuento en el producto', n(l.descuento_propio))}
        {fila('Pasamanos Multiplica', n(l.multiplica))}
        {fila('Beneficio Club', n(l.club))}
        {fila('Tu cupón', n(l.cupon_tienda))}
        <div className="flex justify-between border-t border-carbon/5 pt-1 font-bold">
          <dt>
            Vendiste <span className="block text-[11px] font-normal text-carbon-500">Lo que pagó el comprador por tus productos</span>
          </dt>
          <dd>{gs(n(l.vendiste))}</dd>
        </div>
        {fila(`Comisión Pasamanos (${n(l.comision_pct)}%)`, n(l.comision))}
        {fila('Envío Club que regalaste', n(l.envio_club))}
        {fila('Puntos Club que regalaste', n(l.cashback))}
        {fila('Puntos de tu campaña de invitaciones', n(l.referidos))}
        <div className="flex justify-between border-t border-carbon/5 pt-1 text-base font-extrabold text-violeta">
          <dt>Para vos</dt>
          <dd>{gs(n(l.para_vos))}</dd>
        </div>
      </dl>
      {deOtros > 0 && (
        <p className="mt-2 text-[12px] font-semibold text-ok">
          Además el comprador pagó {gs(deOtros)} con puntos, aporte o cupón de Pasamanos: no se te descuenta, cobrás la venta completa.
        </p>
      )}
      <p className="mt-2 text-[11px] text-carbon-500">Los descuentos los pone tu tienda; la comisión se calcula sobre lo que pagó el comprador por tus productos.</p>
    </section>
  );
}
