'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, Paperclip, X } from 'lucide-react';
import { crearClienteNavegador } from '@/lib/supabase/client';
import { comprimirImagen, idAleatorio } from '@/lib/imagen';
import { informarEntrega } from '../actions';

function ahoraLocal() {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}

export function FormEntrega({ pedidoId, usuarioId, yaInformada }: { pedidoId: string; usuarioId: string; yaInformada: boolean }) {
  const router = useRouter();
  const [viajeId, setViajeId] = useState('');
  const [enlace, setEnlace] = useState('');
  const [cuando, setCuando] = useState(yaInformada ? '' : ahoraLocal());
  const [nota, setNota] = useState('');
  const [archivos, setArchivos] = useState<File[]>([]);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  const [listo, setListo] = useState(false);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setEnviando(true);
    try {
      const supabase = crearClienteNavegador();
      const paths: string[] = [];
      for (const a of archivos) {
        const pdf = a.type === 'application/pdf';
        const blob = pdf ? a : await comprimirImagen(a, 1800, 0.85);
        const path = `${usuarioId}/${pedidoId}/${idAleatorio()}.${pdf ? 'pdf' : 'jpg'}`;
        const { error: err } = await supabase.storage.from('entregas').upload(path, blob, { contentType: pdf ? 'application/pdf' : 'image/jpeg' });
        if (err) throw new Error('No pudimos subir un archivo: ' + err.message);
        paths.push(path);
      }
      const r = await informarEntrega({
        pedidoId,
        viajeId,
        enlace,
        entregadoEn: cuando ? new Date(cuando).toISOString() : null,
        nota,
        archivos: paths,
      });
      if (r.error) throw new Error(r.error);
      setArchivos([]);
      setViajeId('');
      setEnlace('');
      setNota('');
      setListo(true);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo enviar');
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form onSubmit={enviar} className="mt-3 space-y-3 text-sm">
      <label className="block">
        <span className="font-bold">Comprobantes y fotos</span>
        <span className="block text-[12px] text-carbon-500">Captura del viaje de Bolt/Uber, comprobante de la transportadora, foto del paquete entregado…</span>
        <div className="mt-1.5 flex flex-wrap gap-2">
          {archivos.map((a, i) => (
            <span key={i} className="flex items-center gap-1 rounded-full bg-lavanda px-3 py-1 text-[12px] font-semibold">
              {a.name.slice(0, 24)}
              <button type="button" aria-label="Quitar" onClick={() => setArchivos(archivos.filter((_, j) => j !== i))}><X className="h-3.5 w-3.5" /></button>
            </span>
          ))}
          <span className="btn-secundario h-9 cursor-pointer px-3 text-[13px]">
            <Paperclip className="h-4 w-4" /> Adjuntar
            <input
              type="file"
              accept="image/*,application/pdf"
              multiple
              className="hidden"
              onChange={(e) => {
                setArchivos([...archivos, ...Array.from(e.target.files ?? [])].slice(0, 6));
                e.target.value = '';
              }}
            />
          </span>
        </div>
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="font-bold">ID del viaje o número de guía</span>
          <input className="campo mt-1 h-11 w-full" value={viajeId} onChange={(e) => setViajeId(e.target.value)} placeholder="Ej. BOLT-8F3K2" />
        </label>
        <label className="block">
          <span className="font-bold">Fecha y hora de entrega</span>
          <input type="datetime-local" className="campo mt-1 h-11 w-full" value={cuando} onChange={(e) => setCuando(e.target.value)} />
        </label>
      </div>
      <label className="block">
        <span className="font-bold">Enlace de seguimiento</span>
        <input className="campo mt-1 h-11 w-full" value={enlace} onChange={(e) => setEnlace(e.target.value)} placeholder="https://…" />
      </label>
      <label className="block">
        <span className="font-bold">Nota</span>
        <textarea className="campo mt-1 min-h-[70px] w-full p-3" value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Ej. lo recibió el portero, Juan" />
      </label>
      {error && <p className="text-error">{error}</p>}
      {listo && <p className="font-bold text-ok">Listo. Le avisamos al comprador para que confirme.</p>}
      <button className="btn-primario h-12 w-full" disabled={enviando}>
        {enviando ? <Loader2 className="h-5 w-5 animate-spin" /> : yaInformada ? 'Agregar evidencia' : 'Informar entrega'}
      </button>
    </form>
  );
}
