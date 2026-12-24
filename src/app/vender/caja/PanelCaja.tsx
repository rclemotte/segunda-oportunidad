'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Loader2, Lock, LockOpen } from 'lucide-react';
import { fechaHora, gs, parseGs } from '@/lib/format';
import { nombreMedio } from '@/lib/ventaLocal';
import { Aviso } from '@/components/ui/Aviso';
import { abrirCaja, cerrarCaja, movimientoCaja } from './actions';

type Turno = { id: string; abierta_en: string; monto_inicial_gs: number } | null;

/** Estado de la caja: abrir, ingresos/egresos y cierre con arqueo */
export function PanelCaja({ turno, esperado, entro }: { turno: Turno; esperado: number; entro: Record<string, number> }) {
  const router = useRouter();
  const [pendiente, start] = useTransition();
  const [modo, setModo] = useState<'' | 'abrir' | 'ingreso' | 'egreso' | 'cerrar'>('');
  const [monto, setMonto] = useState('');
  const [texto, setTexto] = useState('');
  const [error, setError] = useState('');

  const ejecutar = (fn: () => Promise<{ error?: string }>) =>
    start(async () => {
      setError('');
      const r = await fn();
      if (r.error) return setError(r.error);
      setModo('');
      setMonto('');
      setTexto('');
      router.refresh();
    });

  const m = parseGs(monto);
  const formulario = modo && (
    <div className="mt-3 space-y-2 rounded-2xl bg-fondo p-3">
      <label className="block">
        <span className="etiqueta-campo">
          {modo === 'abrir' ? 'Efectivo con el que abrís' : modo === 'cerrar' ? 'Efectivo que contaste' : 'Monto'}
        </span>
        <input className="campo text-[16px]" inputMode="numeric" value={m ? m.toLocaleString('es-PY').replace(/,/g, '.') : ''} onChange={(e) => setMonto(e.target.value)} placeholder="Gs." autoFocus />
      </label>
      {modo !== 'abrir' && (
        <input className="campo text-[16px]" value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={120} placeholder={modo === 'cerrar' ? 'Notas del cierre (opcional)' : 'Concepto (ej. bolsas, cambio)'} />
      )}
      {modo === 'egreso' && (
        <p className="text-[12.5px] leading-snug text-carbon-500">¿Es un gasto del negocio? Cargalo en <Link href="/vender/gastos/nuevo" className="font-bold text-violeta underline">Gastos</Link>: sale de la caja y además se descuenta de tu ganancia.</p>
      )}
      {modo === 'cerrar' && monto !== '' && (
        <p className={`text-sm font-bold ${m - esperado === 0 ? 'text-ok' : 'text-alerta'}`}>
          {m - esperado === 0 ? 'Cuadra justo' : m > esperado ? `Sobran ${gs(m - esperado)}` : `Faltan ${gs(esperado - m)}`}
        </p>
      )}
      <div className="flex gap-2">
        <button
          type="button"
          className="btn-primario h-10 flex-1 text-sm"
          disabled={pendiente}
          onClick={() =>
            ejecutar(() =>
              modo === 'abrir' ? abrirCaja(m) : modo === 'cerrar' ? cerrarCaja(m, texto) : movimientoCaja(modo, m, texto),
            )
          }
        >
          {pendiente && <Loader2 className="h-4 w-4 animate-spin" />} Confirmar
        </button>
        <button type="button" className="btn-secundario h-10 px-4 text-sm" onClick={() => setModo('')}>Cancelar</button>
      </div>
    </div>
  );

  if (!turno) {
    return (
      <section className="tarjeta p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="flex items-center gap-2 text-sm"><Lock className="h-4 w-4 text-carbon-500" /> <b>Caja cerrada.</b> Podés vender igual; abrila para llevar el arqueo del efectivo.</p>
          {!modo && <button type="button" className="btn-secundario h-9 px-4 text-sm" onClick={() => setModo('abrir')}>Abrir caja</button>}
        </div>
        {formulario}
        {error && <div className="mt-2"><Aviso tipo="error">{error}</Aviso></div>}
      </section>
    );
  }

  const total = Object.values(entro).reduce((s, v) => s + v, 0);
  return (
    <section className="tarjeta p-4">
      <p className="flex items-center gap-2 text-[13.5px] font-bold text-ok"><LockOpen className="h-4 w-4" aria-hidden /> Caja abierta <span className="font-semibold text-carbon-500">desde {fechaHora(turno.abierta_en)}</span></p>
      <p className="mt-3 text-[12.5px] font-semibold text-carbon-500">Efectivo que debería haber</p>
      <p className="text-[clamp(24px,7vw,30px)] font-extrabold leading-tight text-tinta">{gs(esperado)}</p>
      {total > 0 && (
        <dl className="mt-3 space-y-1 border-t border-violeta-100 pt-3 text-[13px]">
          {Object.entries(entro).map(([m, v]) => (
            <div key={m} className="flex justify-between"><dt className="text-carbon-500">{nombreMedio(m)}</dt><dd className="font-bold">{gs(v)}</dd></div>
          ))}
          <div className="flex justify-between"><dt className="font-bold">Cobrado en el turno</dt><dd className="font-extrabold text-violeta">{gs(total)}</dd></div>
        </dl>
      )}
      {!modo && (
        <div className="mt-3 grid grid-cols-3 gap-2">
          <button type="button" className="btn-secundario h-11 px-1 text-[13px]" onClick={() => setModo('ingreso')}>+ Ingreso</button>
          <button type="button" className="btn-secundario h-11 px-1 text-[13px]" onClick={() => setModo('egreso')}>− Salida</button>
          <button type="button" className="btn-primario h-11 px-1 text-[13px]" onClick={() => setModo('cerrar')}>Cerrar caja</button>
        </div>
      )}
      {formulario}
      {error && <div className="mt-2"><Aviso tipo="error">{error}</Aviso></div>}
    </section>
  );
}
