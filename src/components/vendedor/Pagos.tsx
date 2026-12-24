'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, Wallet } from 'lucide-react';
import { gs } from '@/lib/format';
import { MEDIOS_PAGO } from '@/lib/ventaLocal';
import { Aviso } from '@/components/ui/Aviso';
import { CampoGs } from '@/components/ui/CampoGs';
import { Hoja } from '@/components/ui/Hoja';
import { Chips } from '@/components/ui/Selectores';

type Respuesta = Promise<{ error?: string }>;

/** Pagar todo o una parte de lo que la tienda debe (compras, gastos y sueldos). `pagar` es la acción del servidor, ya con su id. */
export function RegistrarPago({ titulo, debe, cajaAbierta, pagar: enviar }: { titulo: string; debe: number; cajaAbierta: boolean; pagar: (monto: number, medio: string, deCaja: boolean) => Respuesta }) {
  const router = useRouter();
  const [abierta, setAbierta] = useState(false);
  const [monto, setMonto] = useState(debe);
  const [medio, setMedio] = useState('transferencia');
  const [deCaja, setDeCaja] = useState(cajaAbierta);
  const [error, setError] = useState('');
  const [pendiente, start] = useTransition();
  const pagar = () =>
    start(async () => {
      setError('');
      const r = await enviar(monto, medio, deCaja && cajaAbierta && medio === 'efectivo');
      if (r.error) return setError(r.error);
      setAbierta(false);
      router.refresh();
    });
  return (
    <>
      <button type="button" className="btn-primario w-full" onClick={() => { setMonto(debe); setError(''); setAbierta(true); }}><Wallet className="h-5 w-5" /> Registrar pago</button>
      <Hoja titulo={titulo} abierta={abierta} cerrar={() => setAbierta(false)}>
        <div className="space-y-4">
          <label className="block"><span className="etiqueta-campo">Cuánto pagaste (Gs.)</span><CampoGs valor={monto} cambiar={setMonto} className="campo text-[20px] font-extrabold" /></label>
          {monto > 0 && monto < debe && <p className="text-[12.5px] text-carbon-500">Te van a quedar por pagar <b>{gs(debe - monto)}</b>.</p>}
          <div><span className="etiqueta-campo -mb-1">Cómo pagaste</span><Chips etiqueta="Cómo pagaste" opciones={MEDIOS_PAGO} valor={medio} elegir={setMedio} /></div>
          {medio === 'efectivo' && cajaAbierta && <SalioDeCaja valor={deCaja} cambiar={setDeCaja} />}
          {error && <Aviso tipo="error">{error}</Aviso>}
          <button type="button" className="btn w-full bg-lima text-violeta-800 hover:bg-lima-600" onClick={pagar} disabled={pendiente || !monto}>{pendiente && <Loader2 className="h-5 w-5 animate-spin" />} Registrar pago de {gs(monto)}</button>
        </div>
      </Hoja>
    </>
  );
}

export function SalioDeCaja({ valor, cambiar }: { valor: boolean; cambiar: (v: boolean) => void }) {
  return (
    <label className="flex min-h-[44px] items-center gap-3 text-[14px]">
      <input type="checkbox" className="h-5 w-5 shrink-0 accent-violeta" checked={valor} onChange={(e) => cambiar(e.target.checked)} />
      <span>El efectivo salió de la caja <span className="text-carbon-500">(se descuenta del arqueo)</span></span>
    </label>
  );
}

/** Botón rojo que pregunta antes de hacer algo que no se deshace. `chico` va dentro de una lista. */
export function BotonConfirmar({ chico, pregunta, accion, volver, children }: { chico?: boolean; pregunta: string; accion: () => Respuesta; volver?: string; children: React.ReactNode }) {
  const router = useRouter();
  const [pendiente, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pendiente}
      className={chico ? 'h-10 shrink-0 px-1 text-[12.5px] font-bold text-error disabled:opacity-50' : 'btn-peligro w-full'}
      onClick={() =>
        confirm(pregunta) &&
        start(async () => {
          const r = await accion();
          if (r.error) return alert(r.error);
          if (volver) router.push(volver);
          router.refresh();
        })
      }
    >
      {children}
    </button>
  );
}
