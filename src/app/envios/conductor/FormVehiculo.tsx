'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { COMBUSTIBLES, type TipoVehiculo, type Vehiculo } from '@/lib/enviosPropios';
import { Aviso } from '@/components/ui/Aviso';
import { guardarVehiculo } from '../actions';

export function FormVehiculo({ tipos, inicial, onListo }: { tipos: TipoVehiculo[]; inicial?: Vehiculo; onListo?: () => void }) {
  const router = useRouter();
  const [d, setD] = useState({
    tipo: inicial?.tipo ?? tipos[0]?.codigo ?? '',
    marca: inicial?.marca ?? '',
    modelo: inicial?.modelo ?? '',
    anio: inicial?.anio ? String(inicial.anio) : '',
    combustible: inicial?.combustible ?? 'nafta',
    matricula: inicial?.matricula ?? '',
    color: inicial?.color ?? '',
    capacidad_litros: inicial?.capacidad_litros ? String(inicial.capacidad_litros) : '',
    peso_max_kg: inicial?.peso_max_kg ? String(inicial.peso_max_kg) : '',
    consumo_km_l: inicial?.consumo_km_l ? String(inicial.consumo_km_l) : '',
    dimensiones: inicial?.dimensiones ?? '',
    compartimiento: inicial?.compartimiento ?? '',
    seguridad: inicial?.seguridad ?? '',
  });
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);
  const tipo = tipos.find((t) => t.codigo === d.tipo);
  const campo = (k: keyof typeof d) => ({
    value: d[k],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setD({ ...d, [k]: e.target.value }),
  });

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setGuardando(true);
    const r = await guardarVehiculo({ ...d, id: inicial?.id ?? '', activo: true });
    setGuardando(false);
    if (r.error) return setError(r.error);
    onListo?.();
    router.refresh();
  }

  return (
    <form onSubmit={guardar} className="grid gap-3 rounded-2xl bg-lavanda/40 p-4 sm:grid-cols-3">
      <label className="sm:col-span-3">
        <span className="etiqueta-campo">Tipo de vehículo *</span>
        <select className="campo" {...campo('tipo')}>{tipos.map((t) => <option key={t.codigo} value={t.codigo}>{t.nombre}</option>)}</select>
      </label>
      <label><span className="etiqueta-campo">Marca *</span><input className="campo" required maxLength={40} {...campo('marca')} /></label>
      <label><span className="etiqueta-campo">Modelo *</span><input className="campo" required maxLength={60} {...campo('modelo')} /></label>
      <label><span className="etiqueta-campo">Año</span><input className="campo" inputMode="numeric" maxLength={4} {...campo('anio')} /></label>
      <label><span className="etiqueta-campo">Matrícula *</span><input className="campo uppercase" required maxLength={15} {...campo('matricula')} /></label>
      <label><span className="etiqueta-campo">Color</span><input className="campo" maxLength={30} {...campo('color')} /></label>
      <label><span className="etiqueta-campo">Combustible</span><select className="campo" {...campo('combustible')}>{COMBUSTIBLES.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select></label>
      <label><span className="etiqueta-campo">Capacidad (litros)</span><input className="campo" inputMode="numeric" placeholder={tipo ? `${tipo.capacidad_litros} (referencia)` : ''} {...campo('capacidad_litros')} /></label>
      <label><span className="etiqueta-campo">Peso máximo (kg)</span><input className="campo" inputMode="decimal" placeholder={tipo ? `${tipo.peso_max_kg} (referencia)` : ''} {...campo('peso_max_kg')} /></label>
      <label><span className="etiqueta-campo">Consumo (km por litro)</span><input className="campo" inputMode="decimal" placeholder={tipo ? `${tipo.consumo_km_l} (referencia)` : ''} {...campo('consumo_km_l')} /></label>
      <label><span className="etiqueta-campo">Medidas del espacio de carga</span><input className="campo" maxLength={120} placeholder="Ej. 45 × 40 × 35 cm" {...campo('dimensiones')} /></label>
      <label><span className="etiqueta-campo">Tipo de compartimiento</span><input className="campo" maxLength={120} placeholder="Baúl, caja con llave, mochila…" {...campo('compartimiento')} /></label>
      <label><span className="etiqueta-campo">Seguridad</span><input className="campo" maxLength={300} placeholder="Alarma, caja con candado…" {...campo('seguridad')} /></label>
      <p className="text-[12px] text-carbon-500 sm:col-span-3">Si dejás vacíos capacidad, peso o consumo, usamos los valores de referencia del tipo de vehículo. Nunca se carga más de lo que permite el fabricante, el soporte o el seguro.</p>
      {error && <div className="sm:col-span-3"><Aviso tipo="error">{error}</Aviso></div>}
      <div className="flex gap-2 sm:col-span-3">
        <button className="btn-primario h-11 px-5 text-sm" disabled={guardando}>{guardando ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Guardar vehículo'}</button>
        {onListo && <button type="button" className="h-11 px-3 text-sm text-carbon-500" onClick={onListo}>Cancelar</button>}
      </div>
    </form>
  );
}
