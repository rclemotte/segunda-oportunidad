'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, Tag } from 'lucide-react';
import { Aviso } from '@/components/ui/Aviso';
import { gs } from '@/lib/format';
import { guardarDescuentoCantidad } from '../actions';

/** El vendedor elige cuánto descuenta si le compran varias prendas juntas. Lo pone él: la comisión se calcula sobre el precio con descuento. */
export function FormDescuento({ pct2: p2, pct3: p3, pct4: p4 = 0, comision }: { pct2: number; pct3: number; pct4?: number; comision: number }) {
  const [pct2, setPct2] = useState(String(p2 || ''));
  const [pct3, setPct3] = useState(String(p3 || ''));
  const [pct4, setPct4] = useState(String(p4 || ''));
  const [error, setError] = useState('');
  const [ok, setOk] = useState(false);
  const [pendiente, start] = useTransition();
  const router = useRouter();

  const a = Math.round(Number(pct2) || 0);
  const b = Math.round(Number(pct3) || 0);
  const c = Math.round(Number(pct4) || 0);
  const efectivo3 = Math.max(a, b);
  // Ejemplo: 3 prendas de Gs. 50.000
  const bruto = 150000;
  const desc = Math.round((bruto * efectivo3) / 100);
  const paraVos = Math.round((bruto - desc) * (1 - comision / 100));
  const sinDesc = Math.round(bruto * (1 - comision / 100));

  const guardar = () =>
    start(async () => {
      setError('');
      setOk(false);
      const r = await guardarDescuentoCantidad(a, b, c);
      if (r.error) return setError(r.error);
      setOk(true);
      router.refresh();
    });

  return (
    <section className="tarjeta space-y-4 p-5">
      <div>
        <h2 className="flex items-center gap-2 text-lg font-extrabold text-violeta">
          <Tag className="h-5 w-5" /> Descuento por llevar varias
        </h2>
        <p className="mt-1 text-sm text-carbon-500">
          Si un comprador lleva varias prendas tuyas en la misma compra, le hacés un descuento sobre el total de tu tienda. Además paga un solo envío. Se muestra
          en tus prendas y en el carrito. Dejalo en 0 para no hacer descuento.
        </p>
      </div>
      <div className="grid grid-cols-3 gap-3">
        <label>
          <span className="etiqueta-campo">2 prendas (%)</span>
          <input className="campo" inputMode="numeric" value={pct2} onChange={(e) => setPct2(e.target.value.replace(/\D/g, '').slice(0, 2))} placeholder="0" />
        </label>
        <label>
          <span className="etiqueta-campo">3 prendas (%)</span>
          <input className="campo" inputMode="numeric" value={pct3} onChange={(e) => setPct3(e.target.value.replace(/\D/g, '').slice(0, 2))} placeholder="0" />
        </label>
        <label>
          <span className="etiqueta-campo">4 o más (%)</span>
          <input className="campo" inputMode="numeric" value={pct4} onChange={(e) => setPct4(e.target.value.replace(/\D/g, '').slice(0, 2))} placeholder="0" />
        </label>
      </div>
      <p className="text-[12px] text-carbon-500">Sugerencia: 5% por 2 prendas, 10% por 3 y 15% por 4 o más (así compensás el envío y te llevan varias). Máximo 20%.</p>
      {efectivo3 > 0 && (
        <div className="rounded-2xl bg-fondo p-3 text-[13px]">
          <p className="font-bold">Ejemplo: te compran 3 prendas de {gs(50000)}</p>
          <p className="text-carbon-500">
            El comprador paga {gs(bruto - desc)} en vez de {gs(bruto)}. Para vos quedan {gs(paraVos)} (sin descuento serían {gs(sinDesc)}). La comisión de
            Pasamanos ({comision}%) se calcula sobre el precio con descuento.
          </p>
        </div>
      )}
      {error && <Aviso tipo="error">{error}</Aviso>}
      {ok && <Aviso tipo="ok">Guardamos tu descuento.</Aviso>}
      <button className="btn-secundario w-full" onClick={guardar} disabled={pendiente}>
        {pendiente && <Loader2 className="h-5 w-5 animate-spin" />} Guardar descuento
      </button>
    </section>
  );
}
