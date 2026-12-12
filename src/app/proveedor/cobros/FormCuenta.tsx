'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import type { Proveedor } from '@/lib/lotes';
import { Aviso } from '@/components/ui/Aviso';
import { guardarCuenta } from '../actions';

export function FormCuenta({ p }: { p: Proveedor }) {
  const router = useRouter();
  const [d, setD] = useState({ banco: p.cuenta_banco ?? '', titular: p.cuenta_titular ?? p.razon_social ?? '', numero: p.cuenta_numero ?? '', documento: p.cuenta_documento ?? p.ruc ?? '', alias: p.cuenta_alias ?? '' });
  const [msg, setMsg] = useState<{ ok?: boolean; t: string } | null>(null);
  const [guardando, setGuardando] = useState(false);
  const c = (k: keyof typeof d) => ({ value: d[k], onChange: (e: React.ChangeEvent<HTMLInputElement>) => setD({ ...d, [k]: e.target.value }) });
  return (
    <form
      className="tarjeta space-y-3 p-5 text-sm"
      onSubmit={async (e) => {
        e.preventDefault();
        setGuardando(true);
        const r = await guardarCuenta(d);
        setGuardando(false);
        setMsg(r.error ? { t: r.error } : { ok: true, t: 'Cuenta guardada.' });
        router.refresh();
      }}
    >
      <h2 className="text-lg font-extrabold text-violeta">Cuenta para recibir los pagos</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <label><span className="etiqueta-campo">Banco *</span><input className="campo" required maxLength={60} {...c('banco')} /></label>
        <label><span className="etiqueta-campo">Titular *</span><input className="campo" required maxLength={120} {...c('titular')} /></label>
        <label><span className="etiqueta-campo">Número de cuenta *</span><input className="campo" required maxLength={40} {...c('numero')} /></label>
        <label><span className="etiqueta-campo">RUC o cédula del titular</span><input className="campo" maxLength={20} {...c('documento')} /></label>
        <label><span className="etiqueta-campo">Alias (opcional)</span><input className="campo" maxLength={60} {...c('alias')} /></label>
      </div>
      {msg && <Aviso tipo={msg.ok ? 'ok' : 'error'}>{msg.t}</Aviso>}
      <button className="btn-primario h-11 px-5" disabled={guardando}>{guardando && <Loader2 className="h-4 w-4 animate-spin" />} Guardar cuenta</button>
    </form>
  );
}
