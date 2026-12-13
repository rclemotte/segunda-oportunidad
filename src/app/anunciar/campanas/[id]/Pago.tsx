'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, Upload } from 'lucide-react';
import { crearClienteNavegador } from '@/lib/supabase/client';
import { comprimirImagen, idAleatorio } from '@/lib/imagen';
import { subirComprobante } from '../../actions';

export function SubirComprobanteAds({ campana, usuarioId, hay }: { campana: string; usuarioId: string; hay: boolean }) {
  const router = useRouter();
  const [subiendo, setSubiendo] = useState(false);
  const [error, setError] = useState('');

  async function elegir(f: File | undefined) {
    if (!f) return;
    setError('');
    setSubiendo(true);
    try {
      const pdf = f.type === 'application/pdf';
      const blob = pdf ? f : await comprimirImagen(f, 1600, 0.85);
      const ruta = `${usuarioId}/ads-pago-${idAleatorio()}.${pdf ? 'pdf' : 'jpg'}`;
      const { error } = await crearClienteNavegador().storage.from('comprobantes').upload(ruta, blob, { contentType: pdf ? 'application/pdf' : 'image/jpeg' });
      if (error) throw new Error(error.message);
      const r = await subirComprobante(campana, ruta);
      if (r.error) throw new Error(r.error);
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSubiendo(false);
    }
  }

  return (
    <div>
      <label className="btn-primario h-12 w-full cursor-pointer text-sm">
        {subiendo ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />} {hay ? 'Cambiar comprobante' : 'Subir comprobante'}
        <input type="file" accept="image/*,application/pdf" className="hidden" onChange={(e) => elegir(e.target.files?.[0])} />
      </label>
      {error && <p className="mt-1 text-[12px] text-error">{error}</p>}
    </div>
  );
}
