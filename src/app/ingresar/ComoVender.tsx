import { Bell, Camera, CheckCircle2, IdCard, Package, Wallet } from 'lucide-react';
import { gs } from '@/lib/format';

const PRECIO_EJEMPLO = 150000;

/**
 * Instructivo con un ejemplo de punta a punta: cómo se vende en Pasamanos.
 * Se muestra en el registro cuando la persona elige vender (o comprar y vender).
 */
export function ComoVender({ comisionPct, nombrePlan }: { comisionPct: number; nombrePlan: string }) {
  const comision = Math.round((PRECIO_EJEMPLO * comisionPct) / 100);
  const recibe = PRECIO_EJEMPLO - comision;

  const pasos = [
    {
      icono: IdCard,
      titulo: 'Completás tus datos de vendedor',
      texto: 'Una sola vez: cédula, WhatsApp y la cuenta donde querés cobrar. Tus datos no se muestran a los compradores.',
    },
    {
      icono: Camera,
      titulo: 'Sacás fotos y publicás',
      texto: 'Con luz natural y fondo liso. Ponés título, talle, estado y precio. Te toma unos 2 minutos.',
      ejemplo: true,
    },
    {
      icono: Bell,
      titulo: 'Alguien la compra',
      texto: 'El comprador paga a Pasamanos y te avisamos al instante. Vos no tenés que cobrarle a nadie.',
    },
    {
      icono: Package,
      titulo: 'La preparás y la retiramos',
      texto: 'Coordinamos con vos el horario de retiro y nosotros se la llevamos al comprador.',
    },
    {
      icono: Wallet,
      titulo: 'Cobrás en tu cuenta',
      texto: `Cuando el comprador la recibe, liberamos tu plata. Con el plan ${nombrePlan} la comisión es ${comisionPct}%.`,
      cuenta: true,
    },
  ];

  return (
    <div className="rounded-2xl border-2 border-lima bg-white p-4">
      <p className="text-[13px] font-extrabold uppercase tracking-wide text-violeta">Así se vende en Pasamanos</p>
      <p className="mb-3 text-[13px] text-carbon-500">Un ejemplo: vendés una campera de jean que ya no usás.</p>
      <ol className="space-y-3">
        {pasos.map((p, i) => (
          <li key={p.titulo} className="flex gap-3">
            <span className="flex flex-col items-center">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-violeta text-white">
                <p.icono className="h-4 w-4" />
              </span>
              {i < pasos.length - 1 && <span className="mt-1 w-0.5 flex-1 bg-lavanda" />}
            </span>
            <div className="flex-1 pb-1">
              <p className="font-extrabold text-violeta">
                {i + 1}. {p.titulo}
              </p>
              <p className="text-[13px] leading-snug text-carbon">{p.texto}</p>

              {p.ejemplo && (
                // Muestra de cómo se ve la publicación
                <div className="mt-2 flex max-w-sm gap-3 rounded-2xl bg-lavanda/60 p-2.5">
                  <div className="grid h-20 w-16 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-[#8FB3E0] to-[#3E6FB0] text-[10px] font-bold text-white">
                    FOTO
                  </div>
                  <div className="min-w-0 text-[12px] leading-snug">
                    <p className="font-extrabold text-carbon">Campera de jean Levi’s celeste</p>
                    <p className="text-carbon-500">Talle M · Muy bueno · Sin detalles</p>
                    <p className="mt-1 text-[15px] font-extrabold text-violeta">{gs(PRECIO_EJEMPLO)}</p>
                  </div>
                </div>
              )}

              {p.cuenta && (
                <div className="mt-2 max-w-sm rounded-2xl bg-lavanda/60 p-3 text-[13px]">
                  <div className="flex justify-between">
                    <span>Precio de venta</span>
                    <span className="font-bold">{gs(PRECIO_EJEMPLO)}</span>
                  </div>
                  <div className="flex justify-between text-carbon-500">
                    <span>Comisión {comisionPct}%</span>
                    <span>− {gs(comision)}</span>
                  </div>
                  <div className="mt-1 flex justify-between border-t border-violeta/20 pt-1 font-extrabold text-violeta">
                    <span className="flex items-center gap-1">
                      <CheckCircle2 className="h-4 w-4 text-ok" /> Recibís
                    </span>
                    <span>{gs(recibe)}</span>
                  </div>
                </div>
              )}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
