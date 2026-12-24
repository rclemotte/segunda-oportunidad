'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Check, Loader2 } from 'lucide-react';
import { gs } from '@/lib/format';
import { Aviso } from '@/components/ui/Aviso';
import { CampoGs } from '@/components/ui/CampoGs';
import { guardarInventario, type DatosInventario } from '../actions';

export function FormInventario({ id, inicial, comision, bloqueado }: { id: string; inicial: DatosInventario; comision: number; bloqueado: boolean }) {
  const router = useRouter();
  const [d, setD] = useState(inicial);
  const [aviso, setAviso] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null);
  const [pendiente, start] = useTransition();
  const poner = (c: Partial<DatosInventario>) => { setD((x) => ({ ...x, ...c })); setAviso(null); };
  const gana = d.precio - d.costo;
  const enPasamanos = gana - Math.round((d.precio * comision) / 100);
  const guardar = () =>
    start(async () => {
      const r = await guardarInventario(id, d);
      setAviso(r.error ? { tipo: 'error', texto: r.error } : { tipo: 'ok', texto: 'Guardado.' });
      if (!r.error) router.refresh();
    });
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <label className="min-w-0"><span className="etiqueta-campo">Costo (Gs.)</span><CampoGs valor={d.costo} cambiar={(costo) => poner({ costo })} className="campo min-w-0 text-[16px]" /></label>
        <label className="min-w-0"><span className="etiqueta-campo">Precio (Gs.)</span><CampoGs valor={d.precio} cambiar={(precio) => poner({ precio })} disabled={bloqueado} className="campo min-w-0 text-[16px] disabled:opacity-50" /></label>
      </div>
      {d.costo > 0 && d.precio > 0 && (
        <p className="rounded-xl bg-lila/60 px-3 py-2 text-[12.5px] leading-snug text-carbon-500">
          Ganás <b className={gana > 0 ? 'text-ok' : 'text-error'}>{gs(gana)}</b> por unidad ({Math.round((gana / d.precio) * 100)}% del precio)
          {comision > 0 && <>. En Pasamanos, <b className={enPasamanos > 0 ? 'text-ok' : 'text-error'}>{gs(enPasamanos)}</b> después de la comisión</>}.
        </p>
      )}
      <label className="block"><span className="etiqueta-campo">SKU</span><input className="campo text-[16px]" value={d.sku} maxLength={40} onChange={(e) => poner({ sku: e.target.value })} placeholder="Tu código interno" /></label>
      <label className="block"><span className="etiqueta-campo">Código de barras</span><input className="campo text-[16px]" value={d.codigo} maxLength={40} inputMode="numeric" onChange={(e) => poner({ codigo: e.target.value })} placeholder="Escribilo o usá tu lector" /></label>
      <label className="block">
        <span className="etiqueta-campo">Avisarme cuando queden</span>
        <input className="campo text-[16px]" inputMode="numeric" value={d.minimo ?? ''} onChange={(e) => { const v = e.target.value.replace(/\D/g, ''); poner({ minimo: v ? Math.min(9999, Number(v)) : null }); }} placeholder="Ej. 3 unidades" />
      </label>
      {aviso && <Aviso tipo={aviso.tipo}>{aviso.texto}</Aviso>}
      <button type="button" className="btn-primario w-full" onClick={guardar} disabled={pendiente}>{pendiente ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} Guardar</button>
    </div>
  );
}
