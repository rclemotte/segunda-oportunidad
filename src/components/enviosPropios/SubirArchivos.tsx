'use client';

import { useState } from 'react';
import { Loader2, Paperclip } from 'lucide-react';
import { crearClienteNavegador } from '@/lib/supabase/client';
import { comprimirImagen, idAleatorio } from '@/lib/imagen';

/** Sube fotos o PDF a un bucket privado, en la carpeta del usuario, y devuelve las rutas. */
export function SubirArchivos({
  bucket,
  usuarioId,
  prefijo,
  rutas,
  onChange,
  max = 4,
  texto = 'Agregar fotos',
}: {
  bucket: string;
  usuarioId: string;
  prefijo: string;
  rutas: string[];
  onChange: (r: string[]) => void;
  max?: number;
  texto?: string;
}) {
  const [subiendo, setSubiendo] = useState(false);
  const [error, setError] = useState('');

  async function elegir(lista: FileList | null) {
    if (!lista?.length) return;
    setError('');
    setSubiendo(true);
    try {
      const supabase = crearClienteNavegador();
      const nuevas: string[] = [];
      for (const a of Array.from(lista).slice(0, max - rutas.length)) {
        const pdf = a.type === 'application/pdf';
        const blob = pdf ? a : await comprimirImagen(a, 1600, 0.82);
        const ruta = `${usuarioId}/${prefijo}-${idAleatorio()}.${pdf ? 'pdf' : 'jpg'}`;
        const { error } = await supabase.storage.from(bucket).upload(ruta, blob, { contentType: pdf ? 'application/pdf' : 'image/jpeg' });
        if (error) throw new Error(error.message);
        nuevas.push(ruta);
      }
      onChange([...rutas, ...nuevas]);
    } catch (e) {
      setError('No pudimos subir el archivo: ' + (e as Error).message);
    } finally {
      setSubiendo(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2 text-[13px]">
      {rutas.length < max && (
        <label className="btn-secundario h-10 cursor-pointer px-3 text-[13px]">
          {subiendo ? <Loader2 className="h-4 w-4 animate-spin" /> : <Paperclip className="h-4 w-4" />} {texto}
          <input type="file" accept="image/*,application/pdf" multiple className="hidden" onChange={(e) => elegir(e.target.files)} />
        </label>
      )}
      {rutas.length > 0 && (
        <span className="text-carbon-500">
          {rutas.length} {rutas.length === 1 ? 'archivo' : 'archivos'} ·{' '}
          <button type="button" className="font-bold text-violeta" onClick={() => onChange([])}>quitar</button>
        </span>
      )}
      {error && <span className="text-error">{error}</span>}
    </div>
  );
}
