'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, Plus } from 'lucide-react';
import type { Sucursal } from '@/lib/enviosPropios';
import { Aviso } from '@/components/ui/Aviso';
import { PinUbicacion } from '@/components/enviosPropios/PinUbicacion';
import { guardarSucursal } from '../actions';

const VACIA = { nombre: '', direccion: '', ciudad: '', departamento: '', referencia: '', horarios_retiro: '' };

export function Sucursales({ sucursales, zonas }: { sucursales: Sucursal[]; zonas: string[] }) {
  const router = useRouter();
  const [editando, setEditando] = useState<string | null>(null); // id o 'nueva'
  const [d, setD] = useState({ ...VACIA, departamento: zonas[0] ?? 'Central' });
  const [lat, setLat] = useState<number | null>(null);
  const [lng, setLng] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);

  function abrir(s?: Sucursal) {
    setError('');
    setEditando(s?.id ?? 'nueva');
    setD(s ? { nombre: s.nombre, direccion: s.direccion, ciudad: s.ciudad, departamento: s.departamento, referencia: s.referencia, horarios_retiro: s.horarios_retiro } : { ...VACIA, departamento: zonas[0] ?? 'Central' });
    setLat(s?.lat ?? null);
    setLng(s?.lng ?? null);
  }

  async function guardar(activo = true) {
    setError('');
    setGuardando(true);
    const r = await guardarSucursal({ ...d, lat, lng, activo, id: editando === 'nueva' ? '' : editando });
    setGuardando(false);
    if (r.error) return setError(r.error);
    setEditando(null);
    router.refresh();
  }

  const campo = (k: keyof typeof d) => ({
    value: d[k],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setD({ ...d, [k]: e.target.value }),
  });

  return (
    <section className="tarjeta space-y-3 p-5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-extrabold text-violeta">Sucursales</h2>
        {!editando && <button type="button" className="btn-secundario h-9 px-3 text-[13px]" onClick={() => abrir()}><Plus className="h-4 w-4" /> Agregar</button>}
      </div>
      <p className="text-[13px] text-carbon-500">Si tenés más de un local o depósito, cargalos para elegir desde dónde sale cada envío.</p>
      {sucursales.map((s) => (
        <div key={s.id} className={`flex items-start justify-between gap-2 rounded-2xl border border-carbon/10 p-3 text-sm ${s.activo ? '' : 'opacity-50'}`}>
          <div>
            <p className="font-bold text-violeta">{s.nombre}{!s.activo && ' (desactivada)'}</p>
            <p className="text-carbon-500">{s.direccion}, {s.ciudad} · {s.horarios_retiro || 'sin horario'}</p>
          </div>
          {!editando && <button type="button" className="text-[13px] font-bold text-violeta" onClick={() => abrir(s)}>Editar</button>}
        </div>
      ))}
      {editando && (
        <div className="grid gap-3 rounded-2xl bg-lavanda/40 p-4 sm:grid-cols-2">
          <label><span className="etiqueta-campo">Nombre *</span><input className="campo" maxLength={80} placeholder="Sucursal Centro" {...campo('nombre')} /></label>
          <label><span className="etiqueta-campo">Horario de retiro</span><input className="campo" maxLength={200} {...campo('horarios_retiro')} /></label>
          <label className="sm:col-span-2"><span className="etiqueta-campo">Dirección *</span><input className="campo" maxLength={200} {...campo('direccion')} /></label>
          <label><span className="etiqueta-campo">Ciudad</span><input className="campo" maxLength={60} {...campo('ciudad')} /></label>
          <label><span className="etiqueta-campo">Departamento</span><select className="campo" {...campo('departamento')}>{zonas.map((z) => <option key={z}>{z}</option>)}</select></label>
          <label className="sm:col-span-2"><span className="etiqueta-campo">Referencia</span><input className="campo" maxLength={200} {...campo('referencia')} /></label>
          <div className="sm:col-span-2"><PinUbicacion lat={lat} lng={lng} onChange={(a, b) => { setLat(a); setLng(b); }} /></div>
          {error && <div className="sm:col-span-2"><Aviso tipo="error">{error}</Aviso></div>}
          <div className="flex flex-wrap gap-2 sm:col-span-2">
            <button type="button" className="btn-primario h-11 px-5 text-sm" onClick={() => guardar(true)} disabled={guardando}>{guardando ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Guardar sucursal'}</button>
            {editando !== 'nueva' && <button type="button" className="btn-secundario h-11 px-4 text-sm" onClick={() => guardar(false)} disabled={guardando}>Desactivar</button>}
            <button type="button" className="h-11 px-3 text-sm text-carbon-500" onClick={() => setEditando(null)}>Cancelar</button>
          </div>
        </div>
      )}
    </section>
  );
}
