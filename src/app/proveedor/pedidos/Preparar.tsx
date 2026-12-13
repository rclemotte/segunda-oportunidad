'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Camera, Loader2, PackageCheck } from 'lucide-react';
import { crearClienteNavegador } from '@/lib/supabase/client';
import { comprimirImagen, idAleatorio } from '@/lib/imagen';
import { Aviso } from '@/components/ui/Aviso';
import { deshacerPreparado, informarFaltante, marcarPreparado } from '../actions';

/** El proveedor declara paquetes y peso y marca el pedido como listo para el retiro. */
export function Preparar({ envioId, usuarioId, pesoEstimado }: { envioId: string; usuarioId: string; pesoEstimado: number | null }) {
  const router = useRouter();
  const [paquetes, setPaquetes] = useState('1');
  const [peso, setPeso] = useState(pesoEstimado ? String(pesoEstimado).replace('.', ',') : '');
  const [dim, setDim] = useState('');
  const [nota, setNota] = useState('');
  const [fotos, setFotos] = useState<File[]>([]);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');

  async function listo() {
    setError('');
    const pesoKg = Number(peso.replace(',', '.'));
    if (!(Number(paquetes) > 0)) return setError('Indicá cuántos paquetes son.');
    if (!(pesoKg > 0)) return setError('Indicá el peso total aproximado en kg.');
    setEnviando(true);
    try {
      const supabase = crearClienteNavegador();
      const rutas: string[] = [];
      for (const f of fotos.slice(0, 4)) {
        const ruta = `${usuarioId}/lote-${idAleatorio()}.jpg`;
        const { error: e } = await supabase.storage.from('envios').upload(ruta, await comprimirImagen(f, 1600, 0.82), { contentType: 'image/jpeg' });
        if (e) throw new Error('No pudimos subir la foto: ' + e.message);
        rutas.push(ruta);
      }
      const r = await marcarPreparado({ envio: envioId, paquetes: Number(paquetes), pesoKg, dimensiones: dim, fotos: rutas, nota });
      if (r.error) throw new Error(r.error);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Algo salió mal');
    }
    setEnviando(false);
  }

  return (
    <div className="space-y-3 rounded-2xl bg-fondo p-3">
      <div className="grid gap-3 sm:grid-cols-4">
        <label><span className="etiqueta-campo">Paquetes</span><input className="campo" inputMode="numeric" value={paquetes} onChange={(e) => setPaquetes(e.target.value.replace(/\D/g, ''))} /></label>
        <label><span className="etiqueta-campo">Peso total (kg)</span><input className="campo" inputMode="decimal" value={peso} onChange={(e) => setPeso(e.target.value.replace(/[^\d,.]/g, ''))} /></label>
        <label className="sm:col-span-2"><span className="etiqueta-campo">Medidas (opcional)</span><input className="campo" maxLength={120} placeholder="60 × 40 × 40 cm" value={dim} onChange={(e) => setDim(e.target.value)} /></label>
        <label className="sm:col-span-4"><span className="etiqueta-campo">Nota para la transportadora (opcional)</span><input className="campo" maxLength={300} value={nota} onChange={(e) => setNota(e.target.value)} /></label>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <label className="btn-secundario h-11 cursor-pointer px-4 text-sm">
          <Camera className="h-4 w-4" /> {fotos.length ? `${fotos.length} foto(s) del embalaje` : 'Fotos del embalaje (opcional)'}
          <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => setFotos(Array.from(e.target.files ?? []))} />
        </label>
        <button className="btn-acento h-11 px-5 text-sm" disabled={enviando} onClick={listo}>
          {enviando ? <Loader2 className="h-4 w-4 animate-spin" /> : <PackageCheck className="h-4 w-4" />} Está listo para retirar
        </button>
      </div>
      {error && <Aviso tipo="error">{error}</Aviso>}
    </div>
  );
}

export function Deshacer({ envioId }: { envioId: string }) {
  const router = useRouter();
  const [error, setError] = useState('');
  return (
    <span>
      <button className="text-[13px] font-bold text-violeta underline" onClick={async () => {
        if (!confirm('¿Volver a abrir el pedido para corregir paquetes o peso? Sale del retiro programado.')) return;
        const r = await deshacerPreparado(envioId);
        if (r.error) setError(r.error);
        router.refresh();
      }}>Corregir paquetes o peso</button>
      {error && <span className="ml-2 text-[12px] text-error">{error}</span>}
    </span>
  );
}

/** "Me falta mercadería": avisa antes de armar, abre un reclamo y Pasamanos le ofrece una solución al comprador. */
export function Faltante({ envioId, unidades }: { envioId: string; unidades: number }) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const [cuantas, setCuantas] = useState('');
  const [desc, setDesc] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  if (!abierto) {
    return <button className="text-[13px] font-bold text-error underline" onClick={() => setAbierto(true)}>Me falta mercadería para este pedido</button>;
  }
  return (
    <div className="space-y-2 rounded-2xl bg-error-bg p-3">
      <p className="font-bold">¿Qué te falta?</p>
      <div className="grid gap-2 sm:grid-cols-[140px_1fr]">
        <label><span className="etiqueta-campo">Unidades (de {unidades})</span>
          <input className="campo" inputMode="numeric" value={cuantas} onChange={(e) => setCuantas(e.target.value.replace(/\D/g, ''))} />
        </label>
        <label><span className="etiqueta-campo">Marca, modelo, talle, color</span>
          <input className="campo" maxLength={500} value={desc} onChange={(e) => setDesc(e.target.value)} />
        </label>
      </div>
      <div className="flex flex-wrap gap-2">
        <button className="btn-primario h-10 px-4 text-sm" disabled={enviando} onClick={async () => {
          setError(''); setEnviando(true);
          const r = await informarFaltante(envioId, Number(cuantas) || 0, desc);
          setEnviando(false);
          if (r.error) return setError(r.error);
          setAbierto(false);
          router.refresh();
        }}>{enviando && <Loader2 className="h-4 w-4 animate-spin" />} Avisar a Pasamanos</button>
        <button className="btn-secundario h-10 px-4 text-sm" onClick={() => setAbierto(false)}>Volver</button>
      </div>
      <p className="text-[12px] text-carbon-500">Le ofrecemos una solución al comprador y te avisamos cómo seguir. Lo que falte se descuenta de tu pago.</p>
      {error && <Aviso tipo="error">{error}</Aviso>}
    </div>
  );
}
