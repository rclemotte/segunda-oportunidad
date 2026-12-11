'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Camera, Loader2, PackageCheck, X } from 'lucide-react';
import { crearClienteNavegador } from '@/lib/supabase/client';
import { comprimirImagen, idAleatorio } from '@/lib/imagen';
import { paqueteListo } from '../actions';

/** El vendedor confirma que el paquete está armado: recién ahí se pide el retiro a la transportadora. */
export function FormPaquete({ pedidoId, usuarioId, pesoMax }: { pedidoId: string; usuarioId: string; pesoMax: number }) {
  const router = useRouter();
  const [bultos, setBultos] = useState('1');
  const [peso, setPeso] = useState('');
  const [medidas, setMedidas] = useState('');
  const [nota, setNota] = useState('');
  const [fotos, setFotos] = useState<File[]>([]);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  const pesoNum = Number(peso.replace(',', '.'));

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!pesoNum || pesoNum <= 0) return setError('Indicá el peso aproximado del paquete.');
    setEnviando(true);
    try {
      const supabase = crearClienteNavegador();
      const paths: string[] = [];
      for (const f of fotos) {
        const blob = await comprimirImagen(f, 1600, 0.82);
        const path = `${usuarioId}/${pedidoId}/${idAleatorio()}.jpg`;
        const { error: err } = await supabase.storage.from('envios').upload(path, blob, { contentType: 'image/jpeg' });
        if (err) throw new Error('No pudimos subir una foto: ' + err.message);
        paths.push(path);
      }
      const r = await paqueteListo({ pedidoId, paquetes: Number(bultos) || 1, pesoKg: pesoNum, dimensiones: medidas, fotos: paths, nota });
      if (r.error) throw new Error(r.error);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo enviar');
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form onSubmit={enviar} className="mt-3 space-y-3 text-sm">
      <div className="grid gap-3 sm:grid-cols-3">
        <label>
          <span className="etiqueta-campo">Bultos</span>
          <input className="campo" inputMode="numeric" value={bultos} onChange={(e) => setBultos(e.target.value.replace(/\D/g, '').slice(0, 2))} />
        </label>
        <label>
          <span className="etiqueta-campo">Peso aproximado (kg)</span>
          <input className="campo" inputMode="decimal" value={peso} onChange={(e) => setPeso(e.target.value)} placeholder="Ej.: 1,5" />
        </label>
        <label>
          <span className="etiqueta-campo">Medidas (opcional)</span>
          <input className="campo" value={medidas} onChange={(e) => setMedidas(e.target.value)} placeholder="30 × 20 × 10 cm" maxLength={40} />
        </label>
      </div>
      {pesoNum > pesoMax && (
        <p className="rounded-xl bg-alerta-bg p-2 text-alerta">Pesa más de {pesoMax} kg: la tarifa queda a cotizar y el equipo te va a contactar.</p>
      )}
      <div>
        <span className="etiqueta-campo">Fotos del paquete cerrado (recomendado)</span>
        <div className="mt-1.5 flex flex-wrap gap-2">
          {fotos.map((f, i) => (
            <span key={i} className="relative">
              <img src={URL.createObjectURL(f)} alt="" className="h-16 w-16 rounded-xl object-cover" />
              <button type="button" onClick={() => setFotos(fotos.filter((_, j) => j !== i))} className="absolute -right-1 -top-1 grid h-5 w-5 place-items-center rounded-full bg-carbon text-white" aria-label="Quitar">
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
          {fotos.length < 4 && (
            <label className="grid h-16 w-16 cursor-pointer place-items-center rounded-xl border-2 border-dashed border-violeta/30 text-violeta">
              <Camera className="h-5 w-5" />
              <input type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => setFotos([...fotos, ...Array.from(e.target.files ?? [])].slice(0, 4))} />
            </label>
          )}
        </div>
      </div>
      <label className="block">
        <span className="etiqueta-campo">Algo que deba saber quien retira (opcional)</span>
        <input className="campo" value={nota} onChange={(e) => setNota(e.target.value)} maxLength={300} placeholder="Frágil, tocar timbre 2…" />
      </label>
      {error && <p className="text-error">{error}</p>}
      <button className="btn-primario h-12 w-full sm:w-auto sm:px-6" disabled={enviando}>
        {enviando ? <Loader2 className="h-4 w-4 animate-spin" /> : <PackageCheck className="h-4 w-4" />} Paquete listo: pedir el retiro
      </button>
    </form>
  );
}
