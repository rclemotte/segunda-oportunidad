'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, ShieldCheck } from 'lucide-react';
import type { Anunciante } from '@/lib/ads';
import { autorizarFinanciero } from '../actions';

/** Autorización de bancos, cooperativas y aseguradoras: sin ella no pueden enviar campañas (0067). */
export function FormAutorizacion({ a, entidades }: { a: Anunciante; entidades: { id: string; nombre: string }[] }) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const [d, setD] = useState({
    entidad_financiera_id: a.entidad_financiera_id ?? '',
    organismo: a.autorizacion_organismo ?? '',
    numero: a.autorizacion_numero ?? '',
    vence: a.autorizacion_vence ?? '',
    verificada: !!a.autorizacion_verificada,
  });
  const [msg, setMsg] = useState('');
  const [guardando, setGuardando] = useState(false);
  const t = (k: 'organismo' | 'numero' | 'vence') => ({ value: d[k], onChange: (x: React.ChangeEvent<HTMLInputElement>) => setD({ ...d, [k]: x.target.value }) });

  if (!abierto)
    return (
      <button className="flex items-center gap-1.5 text-[13px] font-bold text-violeta underline" onClick={() => setAbierto(true)}>
        <ShieldCheck className="h-4 w-4" /> {a.autorizacion_verificada ? 'Ver autorización' : 'Cargar autorización'}
      </button>
    );
  return (
    <div className="space-y-2 rounded-2xl bg-lila/40 p-3 text-[13px]">
      <label className="block">
        <span className="etiqueta-campo">Entidad en Pasamanos (opcional)</span>
        <select className="campo" value={d.entidad_financiera_id} onChange={(x) => setD({ ...d, entidad_financiera_id: x.target.value })}>
          <option value="">Sin vincular</option>
          {entidades.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
        </select>
      </label>
      <div className="grid gap-2 sm:grid-cols-3">
        <label className="block"><span className="etiqueta-campo">Organismo</span><input className="campo" placeholder="BCP, INCOOP, SIS" {...t('organismo')} /></label>
        <label className="block"><span className="etiqueta-campo">Número / resolución</span><input className="campo" {...t('numero')} /></label>
        <label className="block"><span className="etiqueta-campo">Vence</span><input className="campo" type="date" {...t('vence')} /></label>
      </div>
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={d.verificada} onChange={(x) => setD({ ...d, verificada: x.target.checked })} />
        Verifiqué la autorización en la fuente oficial
      </label>
      <p className="text-[12px] text-carbon-500">Sin autorización verificada y vigente no puede enviar campañas. Si vence, sus campañas se pausan solas.</p>
      {msg && <p className="text-[12px] text-error">{msg}</p>}
      <div className="flex gap-2">
        <button
          className="btn-primario h-9 px-4 text-[13px]"
          disabled={guardando}
          onClick={async () => {
            setGuardando(true);
            setMsg('');
            const r = await autorizarFinanciero(a.id, d);
            setGuardando(false);
            if (r.error) setMsg(r.error);
            else {
              setAbierto(false);
              router.refresh();
            }
          }}
        >
          {guardando ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Guardar'}
        </button>
        <button className="btn-secundario h-9 px-3 text-[13px]" onClick={() => setAbierto(false)}>Cerrar</button>
      </div>
    </div>
  );
}
