import Link from 'next/link';
import { Star } from 'lucide-react';
import { fecha, gs } from '@/lib/format';

/** Tienda Fundadora (0032): 60 días de Profesional regalados por Pasamanos, una vez por tienda. */
export function TarjetaFundadora({
  desde,
  hasta,
  vendidoEnElPeriodo,
  comisionGratis,
  comisionPro,
  nombrePro,
  ahora,
}: {
  desde: string;
  hasta: string;
  vendidoEnElPeriodo: number;
  comisionGratis: number;
  comisionPro: number;
  nombrePro: string;
  ahora: number;
}) {
  const fin = new Date(hasta).getTime();
  const total = Math.max(1, Math.round((fin - new Date(desde).getTime()) / 86400000));
  const quedan = Math.max(0, Math.ceil((fin - ahora) / 86400000));
  const vigente = quedan > 0;
  const ahorro = Math.round((vendidoEnElPeriodo * Math.max(0, comisionGratis - comisionPro)) / 100);
  const avance = Math.min(100, Math.round(((total - quedan) / total) * 100));

  return (
    <section className="tarjeta mt-4 overflow-hidden border-2 border-lima p-0">
      <div className="flex items-center gap-3 bg-lima px-4 py-3 text-violeta">
        <Star className="h-5 w-5 shrink-0" />
        <p className="font-extrabold">Sos Tienda Fundadora de Pasamanos</p>
      </div>
      <div className="space-y-3 p-4 text-sm">
        {vigente ? (
          <p>
            Tenés el plan <b>{nombrePro}</b> gratis del {fecha(desde)} al <b>{fecha(hasta)}</b>: tienda propia, inventario, punto de venta y {comisionPro}% de comisión.
          </p>
        ) : (
          <p>
            Tus 60 días de <b>{nombrePro}</b> gratis terminaron el {fecha(hasta)}. Tus pedidos, datos e historial siguen igual.
          </p>
        )}
        <div>
          <div className="h-2 overflow-hidden rounded-full bg-lavanda">
            <div className="h-full rounded-full bg-violeta" style={{ width: `${avance}%` }} />
          </div>
          <p className="mt-1 text-[12px] text-carbon-500">{vigente ? `Te quedan ${quedan} ${quedan === 1 ? 'día' : 'días'} de ${total}` : 'Período terminado'}</p>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-2xl bg-lavanda/50 p-3">
            <p className="text-[12px] text-carbon-500">Vendiste en este período</p>
            <p className="text-lg font-extrabold text-violeta">{gs(vendidoEnElPeriodo)}</p>
          </div>
          <div className="rounded-2xl bg-lavanda/50 p-3">
            <p className="text-[12px] text-carbon-500">Ahorraste en comisión</p>
            <p className="text-lg font-extrabold text-violeta">{gs(ahorro)}</p>
            <p className="text-[11px] text-carbon-500">
              {comisionPro}% en vez de {comisionGratis}%
            </p>
          </div>
        </div>
        {quedan <= 7 && (
          <p className="font-bold text-alerta">
            {vigente ? 'Se termina pronto. ' : ''}Para seguir con tienda propia y {comisionPro}% de comisión, renová tu plan.{' '}
            <Link href="/vender/suscripcion" className="text-violeta underline">
              Ver planes
            </Link>
          </p>
        )}
      </div>
    </section>
  );
}
