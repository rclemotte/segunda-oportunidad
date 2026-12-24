'use client';

import { useState } from 'react';
import { Loader2, Paperclip, Trash2 } from 'lucide-react';
import { comprimirImagen, idAleatorio } from '@/lib/imagen';
import { crearClienteNavegador } from '@/lib/supabase/client';

const PESO_MAX = 5 * 1024 * 1024;

/** Foto o PDF del comprobante. Va al bucket privado "gastos" (0107); `ruta` es lo que se guarda en el gasto. */
export function Comprobante({ usuarioId, ruta, cambiar }: { usuarioId: string; ruta: string | null; cambiar: (ruta: string | null) => void }) {
  const [subiendo, setSubiendo] = useState(false);
  const [error, setError] = useState('');
  async function subir(archivo?: File) {
    if (!archivo) return;
    setError('');
    setSubiendo(true);
    const pdf = archivo.type === 'application/pdf';
    const blob = pdf ? archivo : await comprimirImagen(archivo, 1400, 0.75);
    if (blob.size > PESO_MAX) {
      setSubiendo(false);
      return setError('El archivo pesa más de 5 MB.');
    }
    const destino = `${usuarioId}/${idAleatorio()}.${pdf ? 'pdf' : 'jpg'}`;
    const { error: e } = await crearClienteNavegador().storage.from('gastos').upload(destino, blob, { contentType: pdf ? 'application/pdf' : 'image/jpeg' });
    setSubiendo(false);
    if (e) return setError('No pudimos subir el comprobante: ' + e.message);
    cambiar(destino);
  }
  return (
    <div>
      {ruta ? (
        <div className="flex min-h-[48px] items-center gap-2 rounded-2xl bg-lila px-3.5 text-[14px] font-bold text-violeta">
          <Paperclip className="h-4 w-4" aria-hidden /> <span className="flex-1">Comprobante cargado</span>
          <button type="button" className="-mr-2 grid h-11 w-11 place-items-center text-carbon-500" onClick={() => cambiar(null)} aria-label="Quitar comprobante"><Trash2 className="h-4 w-4" /></button>
        </div>
      ) : (
        <label className={`btn-secundario w-full cursor-pointer ${subiendo ? 'pointer-events-none opacity-60' : ''}`}>
          {subiendo ? <Loader2 className="h-4 w-4 animate-spin" /> : <Paperclip className="h-4 w-4" />} {subiendo ? 'Subiendo…' : 'Adjuntar comprobante'}
          <input type="file" accept="image/*,application/pdf" className="sr-only" onChange={(e) => { subir(e.target.files?.[0]); e.target.value = ''; }} />
        </label>
      )}
      {error && <p className="mt-1 text-[12.5px] font-bold text-error">{error}</p>}
    </div>
  );
}
