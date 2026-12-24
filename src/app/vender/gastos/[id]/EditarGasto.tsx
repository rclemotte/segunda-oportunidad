'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, Pencil } from 'lucide-react';
import { gs } from '@/lib/format';
import type { DetalleSueldo } from '@/lib/gastos';
import { Aviso } from '@/components/ui/Aviso';
import { CampoGs } from '@/components/ui/CampoGs';
import { Hoja } from '@/components/ui/Hoja';
import { ajustarSueldo } from '../actions';
import { FormGasto, type GastoEditable } from '../FormGasto';

export function EditarGasto({ id, usuarioId, datos }: { id: string; usuarioId: string; datos: GastoEditable }) {
  const [abierta, setAbierta] = useState(false);
  return (
    <>
      <button type="button" className="btn-secundario w-full" onClick={() => setAbierta(true)}><Pencil className="h-4 w-4" /> Editar</button>
      <Hoja titulo="Editar gasto" abierta={abierta} cerrar={() => setAbierta(false)}>
        <FormGasto usuarioId={usuarioId} editar={{ id, datos, listo: () => setAbierta(false) }} />
      </Hoja>
    </>
  );
}

export function AjustarSueldo({ id, sueldo, nota: notaInicial }: { id: string; sueldo: DetalleSueldo; nota: string }) {
  const router = useRouter();
  const [abierta, setAbierta] = useState(false);
  const [d, setD] = useState(sueldo);
  const [nota, setNota] = useState(notaInicial);
  const [error, setError] = useState('');
  const [pendiente, start] = useTransition();
  const total = d.sueldo + d.comision + d.extra - d.descuento;
  const guardar = () =>
    start(async () => {
      const r = await ajustarSueldo(id, { ...d, nota });
      if (r.error) return setError(r.error);
      setAbierta(false);
      router.refresh();
    });
  return (
    <>
      <button type="button" className="btn-secundario w-full" onClick={() => { setD(sueldo); setNota(notaInicial); setError(''); setAbierta(true); }}><Pencil className="h-4 w-4" /> Extras y descuentos</button>
      <Hoja titulo="Ajustar este mes" abierta={abierta} cerrar={() => setAbierta(false)}>
        <div className="space-y-3">
          <label className="block"><span className="etiqueta-campo">Sueldo del mes</span><CampoGs valor={d.sueldo} cambiar={(v) => setD({ ...d, sueldo: v })} className="campo text-[16px]" /></label>
          <label className="block"><span className="etiqueta-campo">Extras (horas, aguinaldo, premios)</span><CampoGs valor={d.extra} cambiar={(v) => setD({ ...d, extra: v })} className="campo text-[16px]" /></label>
          <label className="block"><span className="etiqueta-campo">Descuentos (IPS, faltas)</span><CampoGs valor={d.descuento} cambiar={(v) => setD({ ...d, descuento: v })} className="campo text-[16px]" /></label>
          <label className="block"><span className="etiqueta-campo">Nota (opcional)</span><input className="campo text-[16px]" value={nota} maxLength={300} onChange={(e) => setNota(e.target.value)} /></label>
          <p className="flex justify-between rounded-2xl bg-lila px-4 py-3 text-[14px]"><span>Total con {gs(d.comision)} de comisiones</span><b>{gs(total)}</b></p>
          {error && <Aviso tipo="error">{error}</Aviso>}
          <button type="button" className="btn-primario w-full" onClick={guardar} disabled={pendiente || total < 0}>{pendiente && <Loader2 className="h-4 w-4 animate-spin" />} Guardar</button>
        </div>
      </Hoja>
    </>
  );
}
