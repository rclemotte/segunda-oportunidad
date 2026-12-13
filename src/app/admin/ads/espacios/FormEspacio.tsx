'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { gs } from '@/lib/format';
import type { Espacio } from '@/lib/ads';
import { guardarEspacio } from '../actions';

const num = (v: string) => Number(v.replace(/[^\d]/g, '')) || 0;

export function FormEspacio({ e }: { e: Espacio }) {
  const router = useRouter();
  const [d, setD] = useState({
    precio_dia_gs: e.precio_dia_gs,
    precio_exclusivo_dia_gs: e.precio_exclusivo_dia_gs ?? 0,
    cupo: e.cupo,
    max_items: e.max_items,
    cpm_gs: e.cpm_gs ?? 0,
    cpc_gs: e.cpc_gs ?? 0,
    activo: e.activo,
    aprobacion_auto: e.aprobacion_auto,
    solo_profesional: e.solo_profesional,
    para_externos: e.para_externos,
    permite_exclusivo: e.permite_exclusivo,
  });
  const [msg, setMsg] = useState('');
  const [guardando, setGuardando] = useState(false);
  const n = (k: keyof typeof d) => ({
    defaultValue: String(d[k]),
    inputMode: 'numeric' as const,
    onChange: (x: React.ChangeEvent<HTMLInputElement>) => setD({ ...d, [k]: num(x.target.value) }),
  });
  const b = (k: keyof typeof d, t: string) => (
    <label className="flex items-center gap-2 text-[13px]">
      <input type="checkbox" checked={!!d[k]} onChange={(x) => setD({ ...d, [k]: x.target.checked })} /> {t}
    </label>
  );

  async function guardar() {
    setMsg('');
    setGuardando(true);
    const r = await guardarEspacio({ codigo: e.codigo, nombre: e.nombre, descripcion: e.descripcion, ...d });
    setGuardando(false);
    setMsg(r.error ?? 'Guardado');
    router.refresh();
  }

  return (
    <div className={`tarjeta space-y-3 p-4 text-sm ${d.activo ? '' : 'opacity-70'}`}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="font-bold text-violeta">{e.nombre}</p>
          <p className="text-[12px] text-carbon-500">{e.ubicacion} · {e.objetivo === 'prenda' ? 'precio por producto' : 'precio por anuncio'}</p>
        </div>
        {b('activo', 'Activo')}
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <label><span className="etiqueta-campo">Gs por día</span><input className="campo" {...n('precio_dia_gs')} /></label>
        <label><span className="etiqueta-campo">Anuncios a la vez{e.cupo_por_categoria ? ' (por categoría)' : ''}</span><input className="campo" {...n('cupo')} /></label>
        {e.objetivo === 'prenda' && <label><span className="etiqueta-campo">Productos por campaña</span><input className="campo" {...n('max_items')} /></label>}
        {d.permite_exclusivo && <label><span className="etiqueta-campo">Exclusivo, Gs por día</span><input className="campo" {...n('precio_exclusivo_dia_gs')} /></label>}
        <label><span className="etiqueta-campo">CPM (apagado)</span><input className="campo" {...n('cpm_gs')} /></label>
        <label><span className="etiqueta-campo">CPC (apagado)</span><input className="campo" {...n('cpc_gs')} /></label>
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        {b('aprobacion_auto', 'Se aprueba solo')}
        {b('solo_profesional', 'Solo Profesional o empresas')}
        {b('para_externos', 'Lo pueden contratar externos')}
        {e.objetivo === 'imagen' && b('permite_exclusivo', 'Se puede comprar exclusivo')}
      </div>
      <div className="flex items-center gap-3">
        <button type="button" className="btn-primario h-10 px-5 text-sm" onClick={guardar} disabled={guardando}>
          {guardando ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Guardar'}
        </button>
        <span className="text-[12px] text-carbon-500">Hoy: {gs(e.precio_dia_gs)} por día · los cambios valen para campañas nuevas</span>
        {msg && <span className={`text-[12px] font-semibold ${msg === 'Guardado' ? 'text-ok' : 'text-error'}`}>{msg}</span>}
      </div>
    </div>
  );
}
