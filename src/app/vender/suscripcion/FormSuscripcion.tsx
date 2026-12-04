'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check, FileCheck2, Landmark, Loader2, Upload } from 'lucide-react';
import { crearClienteNavegador } from '@/lib/supabase/client';
import { comprimirImagen, idAleatorio } from '@/lib/imagen';
import { CODIGOS_PLAN, beneficiosPlan, type CodigoPlan, type Plan, type PlanPago } from '@/lib/catalogo';
import { gs } from '@/lib/format';
import { Aviso } from '@/components/ui/Aviso';
import { solicitarSuscripcion } from './actions';

type Cuenta = { banco: string; titular: string; numero: string; documento: string; alias: string };

export function FormSuscripcion({
  usuarioId,
  planes,
  planActual,
  dias,
  cuenta,
  planInicial,
}: {
  usuarioId: string;
  planes: Record<CodigoPlan, Plan>;
  planActual: CodigoPlan;
  dias: number;
  cuenta: Cuenta;
  planInicial: PlanPago;
}) {
  const router = useRouter();
  const [plan, setPlan] = useState<PlanPago>(planInicial);
  const [archivo, setArchivo] = useState<File | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  const precio = planes[plan].precio_gs;

  async function enviar() {
    setError('');
    if (!archivo) return setError('Adjuntá el comprobante de la transferencia');
    setEnviando(true);
    try {
      const supabase = crearClienteNavegador();
      const esPdf = archivo.type === 'application/pdf';
      const blob = esPdf ? archivo : await comprimirImagen(archivo, 1800, 0.85);
      const path = `${usuarioId}/suscripcion-${idAleatorio()}.${esPdf ? 'pdf' : 'jpg'}`;
      const { error: errSubida } = await supabase.storage
        .from('comprobantes')
        .upload(path, blob, { contentType: esPdf ? 'application/pdf' : 'image/jpeg' });
      if (errSubida) throw new Error('No pudimos subir el comprobante: ' + errSubida.message);
      const r = await solicitarSuscripcion(plan, path);
      if (r.error) throw new Error(r.error);
      router.replace('/vender/suscripcion?enviado=1');
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Algo salió mal');
      setEnviando(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {CODIGOS_PLAN.map((k) => {
          const p = planes[k];
          const pago = k !== 'ninguno';
          const activo = plan === k;
          return (
            <button
              key={k}
              type="button"
              disabled={!pago}
              onClick={() => pago && setPlan(k as PlanPago)}
              className={`tarjeta relative p-5 text-left transition ${activo ? 'ring-2 ring-violeta' : pago ? 'hover:bg-lavanda/40' : 'cursor-default opacity-80'}`}
            >
              {k === 'pro' && (
                <span className="absolute -top-2.5 right-4 rounded-full bg-lima px-2.5 py-0.5 text-[11px] font-bold text-violeta">Más elegido</span>
              )}
              <p className="text-lg font-extrabold text-violeta">{p.nombre}</p>
              <p className="font-extrabold text-violeta">
                {pago ? gs(p.precio_gs) : 'Gs. 0'} <span className="text-[12px] font-semibold text-carbon-500">/ {pago ? `${dias} días` : 'siempre'}</span>
              </p>
              {planActual === k && <p className="mt-1 text-[12px] font-bold text-ok">Tu plan actual</p>}
              <ul className="mt-3 space-y-1.5 text-[13px]">
                {beneficiosPlan(p).map((b) => (
                  <li key={b} className="flex items-start gap-2">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-ok" /> {b}
                  </li>
                ))}
              </ul>
            </button>
          );
        })}
      </div>

      <section className="tarjeta space-y-4 p-5">
        <h2 className="flex items-center gap-2 font-extrabold text-violeta">
          <Landmark className="h-5 w-5" /> Pagá por transferencia
        </h2>
        <p className="text-sm text-carbon-500">
          Transferí <b className="text-violeta">{gs(precio)}</b> para el plan {planes[plan].nombre} y adjuntá el comprobante. Lo activamos apenas validamos el pago.
        </p>
        <dl className="divide-y divide-carbon/5 rounded-2xl bg-fondo px-4 text-sm">
          {[
            ['Banco', cuenta.banco],
            ['Titular', cuenta.titular],
            ['Número de cuenta', cuenta.numero],
            ['CI / RUC', cuenta.documento],
            ['Alias', cuenta.alias],
            ['Monto', gs(precio)],
          ]
            .filter(([, v]) => v)
            .map(([k, v]) => (
              <div key={k} className="flex justify-between gap-3 py-2.5">
                <dt className="text-carbon-500">{k}</dt>
                <dd className="text-right font-bold">{v}</dd>
              </div>
            ))}
        </dl>
        <label
          className={`flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 border-dashed p-6 text-center transition ${archivo ? 'border-ok bg-ok-bg' : 'border-violeta/30 hover:bg-lavanda/50'}`}
        >
          {archivo ? <FileCheck2 className="h-7 w-7 text-ok" /> : <Upload className="h-7 w-7 text-violeta" />}
          <span className="text-sm font-bold text-violeta">{archivo ? archivo.name : 'Adjuntar comprobante'}</span>
          <span className="text-[12px] text-carbon-500">{archivo ? 'Tocá para cambiarlo' : 'Captura de pantalla o PDF de tu banco o billetera'}</span>
          <input type="file" accept="image/*,application/pdf" className="hidden" onChange={(e) => setArchivo(e.target.files?.[0] ?? null)} />
        </label>
      </section>

      {error && <Aviso tipo="error">{error}</Aviso>}
      <button className="btn-primario w-full" onClick={enviar} disabled={enviando || !archivo}>
        {enviando ? <Loader2 className="h-5 w-5 animate-spin" /> : null}
        {enviando ? 'Enviando…' : `Enviar comprobante · ${gs(precio)}`}
      </button>
    </div>
  );
}
