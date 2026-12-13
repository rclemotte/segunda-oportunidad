'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import type { Paquete } from '@/lib/ads';
import { guardarPaquete } from '../actions';

const num = (v: string) => Number(v.replace(/[^\d]/g, '')) || 0;
const PARA = [
  { id: 'todos', nombre: 'Todos los anunciantes' },
  { id: 'externos', nombre: 'Marcas y empresas (no vendedores)' },
  { id: 'financieros', nombre: 'Bancos, cooperativas y aseguradoras' },
];

/** Alta y edición de paquetes corporativos. Son una propuesta comercial: la campaña real se arma después con el anunciante. */
export function FormPaquete({ p }: { p?: Paquete }) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const [d, setD] = useState({
    nombre: p?.nombre ?? '',
    descripcion: p?.descripcion ?? '',
    incluye: (p?.incluye ?? []).join('\n'),
    dias: p?.dias ?? 30,
    precio_desde_gs: p?.precio_desde_gs ?? 0,
    para: p?.para ?? 'todos',
    activo: p?.activo ?? true,
    orden: p?.orden ?? 0,
  });
  const [msg, setMsg] = useState('');
  const [guardando, setGuardando] = useState(false);

  if (!abierto)
    return (
      <button className={p ? 'text-[13px] font-bold text-violeta underline' : 'btn-primario h-10 px-4 text-sm'} onClick={() => setAbierto(true)}>
        {p ? 'Editar' : 'Nuevo paquete'}
      </button>
    );
  return (
    <div className="space-y-2 rounded-2xl bg-lila/40 p-3 text-[13px]">
      <label className="block"><span className="etiqueta-campo">Nombre</span><input className="campo" value={d.nombre} maxLength={80} onChange={(x) => setD({ ...d, nombre: x.target.value })} /></label>
      <label className="block"><span className="etiqueta-campo">Descripción</span><textarea className="campo min-h-[60px]" maxLength={400} value={d.descripcion} onChange={(x) => setD({ ...d, descripcion: x.target.value })} /></label>
      <label className="block"><span className="etiqueta-campo">Qué incluye (uno por línea)</span><textarea className="campo min-h-[80px]" value={d.incluye} onChange={(x) => setD({ ...d, incluye: x.target.value })} /></label>
      <div className="grid gap-2 sm:grid-cols-3">
        <label className="block"><span className="etiqueta-campo">Días</span><input className="campo" inputMode="numeric" defaultValue={String(d.dias)} onChange={(x) => setD({ ...d, dias: num(x.target.value) })} /></label>
        <label className="block"><span className="etiqueta-campo">Desde Gs.</span><input className="campo" inputMode="numeric" defaultValue={String(d.precio_desde_gs)} onChange={(x) => setD({ ...d, precio_desde_gs: num(x.target.value) })} /></label>
        <label className="block"><span className="etiqueta-campo">Orden</span><input className="campo" inputMode="numeric" defaultValue={String(d.orden)} onChange={(x) => setD({ ...d, orden: num(x.target.value) })} /></label>
      </div>
      <label className="block">
        <span className="etiqueta-campo">Para</span>
        <select className="campo" value={d.para} onChange={(x) => setD({ ...d, para: x.target.value as Paquete['para'] })}>
          {PARA.map((o) => <option key={o.id} value={o.id}>{o.nombre}</option>)}
        </select>
      </label>
      <label className="flex items-center gap-2"><input type="checkbox" checked={d.activo} onChange={(x) => setD({ ...d, activo: x.target.checked })} /> Visible en /anunciar</label>
      {msg && <p className="text-[12px] text-error">{msg}</p>}
      <div className="flex gap-2">
        <button
          className="btn-primario h-9 px-4 text-[13px]"
          disabled={guardando || d.nombre.trim().length < 3}
          onClick={async () => {
            setGuardando(true);
            setMsg('');
            const r = await guardarPaquete(p?.id ?? null, { ...d, incluye: d.incluye.split('\n') });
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
