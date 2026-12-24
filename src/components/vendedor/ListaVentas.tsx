import Link from 'next/link';
import { Package } from 'lucide-react';
import { fecha, gs } from '@/lib/format';
import { ESTADOS_EN_CURSO, ESTADOS_PEDIDO, nombreEnvio } from '@/lib/catalogo';
import { urlFoto } from '@/lib/storage';
import { Etiqueta } from '@/components/ui/Etiqueta';

export type Venta = {
  id: string;
  estado: string;
  subtotal_gs: number;
  comision_gs: number;
  /** Descuento que puso el vendedor y el que aportó Pasamanos (0031/0034) */
  descuento_gs?: number;
  aporte_pasamanos_gs?: number;
  /** Parte del envío que regala la tienda a socios del Club (0044) */
  envio_tienda_gs?: number;
  /** Puntos Club que regaló la tienda al socio (0046) */
  cashback_pts?: number;
  /** Puntos de la campaña de invitaciones de la tienda (0047) */
  referido_pts?: number;
  metodo_envio: string;
  ciudad_destino: string;
  guia: string | null;
  horario_vendedor: string | null;
  creado_en: string;
  pedido_items: { id: string; titulo: string; talle: string; foto: string | null }[];
};

/** Ventas del vendedor con su liquidación, el retiro acordado y el acceso para informar la entrega. */
export function ListaVentas({ ventas }: { ventas: Venta[] }) {
  return (
    <ul className="space-y-3">
      {ventas.map((v) => {
        const e = ESTADOS_PEDIDO[v.estado];
        return (
          <li key={v.id} className="tarjeta p-4">
            <div className="flex items-start gap-3">
              <img src={urlFoto(v.pedido_items[0]?.foto)} alt="" className="h-16 w-14 shrink-0 rounded-xl object-cover" />
              <div className="min-w-0 flex-1">
                <p className="truncate font-bold">{v.pedido_items.map((i) => i.titulo).join(', ')}</p>
                <p className="text-[12px] text-carbon-500">
                  {fecha(v.creado_en)} · {nombreEnvio(v.metodo_envio)}
                  {v.ciudad_destino && ` a ${v.ciudad_destino}`}
                </p>
                <div className="mt-1.5">
                  <Etiqueta tono={e?.tono}>{e?.nombre}</Etiqueta>
                </div>
              </div>
            </div>
            {/* Liquidación (spec §10): cuánto vendió, la comisión, cuánto recibe y quién puso cada descuento */}
            <dl className="mt-3 space-y-1 rounded-2xl bg-fondo p-3 text-[13px]">
              {(v.descuento_gs ?? 0) > 0 && (
                <>
                  <div className="flex justify-between text-carbon-500"><dt>Precio publicado</dt><dd>{gs(v.subtotal_gs + v.descuento_gs!)}</dd></div>
                  <div className="flex justify-between text-carbon-500"><dt>Tu descuento</dt><dd>−{gs(v.descuento_gs!)}</dd></div>
                </>
              )}
              <div className="flex justify-between text-carbon-500"><dt>Vendiste</dt><dd>{gs(v.subtotal_gs)}</dd></div>
              <div className="flex justify-between text-carbon-500"><dt>Comisión Pasamanos</dt><dd>−{gs(v.comision_gs)}</dd></div>
              {(v.envio_tienda_gs ?? 0) > 0 && (
                <div className="flex justify-between text-carbon-500"><dt>Envío Club que regalaste</dt><dd>−{gs(v.envio_tienda_gs!)}</dd></div>
              )}
              {(v.referido_pts ?? 0) > 0 && (
                <div className="flex justify-between text-carbon-500"><dt>Puntos de tu campaña de invitaciones</dt><dd>−{gs(v.referido_pts!)}</dd></div>
              )}
              {(v.cashback_pts ?? 0) > 0 && (
                <div className="flex justify-between text-carbon-500"><dt>Puntos Club que regalaste</dt><dd>−{gs(v.cashback_pts!)}</dd></div>
              )}
              <div className="flex justify-between border-t border-carbon/5 pt-1 font-extrabold text-violeta"><dt>Para vos</dt><dd>{gs(v.subtotal_gs - v.comision_gs - (v.envio_tienda_gs ?? 0) - (v.cashback_pts ?? 0) - (v.referido_pts ?? 0))}</dd></div>
              {(v.aporte_pasamanos_gs ?? 0) > 0 && (
                <p className="pt-1 text-[12px] font-semibold text-ok">
                  Además Pasamanos le hizo al comprador un descuento de {gs(v.aporte_pasamanos_gs!)} que paga Pasamanos: no se te descuenta.
                </p>
              )}
            </dl>
            {v.horario_vendedor && ESTADOS_EN_CURSO.includes(v.estado) && (
              <p className="mt-2 text-[12px] text-carbon-500">Retiro acordado: <b>{v.horario_vendedor}</b>. Tené el paquete listo.</p>
            )}
            {v.guia && <p className="mt-2 text-[12px] text-carbon-500">Guía: {v.guia}</p>}
            {(ESTADOS_EN_CURSO.includes(v.estado) || v.estado === 'preparar_envio') && (
              <Link href={`/vender/ventas/${v.id}`} className="btn-secundario mt-3 h-10 w-full text-sm">
                <Package className="h-4 w-4" /> Informar entrega o cargar código
              </Link>
            )}
          </li>
        );
      })}
    </ul>
  );
}
