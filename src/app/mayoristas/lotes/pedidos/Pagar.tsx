'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, Upload } from 'lucide-react';
import { crearClienteNavegador } from '@/lib/supabase/client';
import { comprimirImagen, idAleatorio } from '@/lib/imagen';
import { Aviso } from '@/components/ui/Aviso';
import { cancelarPedidoLote, informarPagoLote } from '../actions';

export function Pagar({ pedidoId, usuarioId, puedePagar, textoCancelar = 'Cancelar pedido' }: { pedidoId: string; usuarioId: string; puedePagar: boolean; textoCancelar?: string }) {
  const router = useRouter();
  const [archivo, setArchivo] = useState<File | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');

  async function enviar() {
    setError('');
    if (!archivo) return setError('Adjuntá el comprobante de la transferencia.');
    setEnviando(true);
    try {
      const supabase = crearClienteNavegador();
      const esPdf = archivo.type === 'application/pdf';
      const blob = esPdf ? archivo : await comprimirImagen(archivo, 1800, 0.85);
      const path = `${usuarioId}/lote-${idAleatorio()}.${esPdf ? 'pdf' : 'jpg'}`;
      const { error: e } = await supabase.storage.from('comprobantes').upload(path, blob, { contentType: esPdf ? 'application/pdf' : 'image/jpeg' });
      if (e) throw new Error('No pudimos subir el comprobante: ' + e.message);
      const r = await informarPagoLote(pedidoId, path);
      if (r.error) throw new Error(r.error);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Algo salió mal');
    }
    setEnviando(false);
  }

  async function cancelar() {
    if (!confirm('¿Cancelar el pedido? Las unidades vuelven al lote.')) return;
    const r = await cancelarPedidoLote(pedidoId);
    if (r.error) setError(r.error);
    router.refresh();
  }

  return (
    <div className="space-y-2">
      {puedePagar && (
        <div className="flex flex-wrap items-center gap-2">
          <label className="btn-secundario h-11 cursor-pointer px-4 text-sm">
            <Upload className="h-4 w-4" /> {archivo ? archivo.name.slice(0, 28) : 'Adjuntar comprobante'}
            <input type="file" accept="image/*,application/pdf" className="hidden" onChange={(e) => setArchivo(e.target.files?.[0] ?? null)} />
          </label>
          <button className="btn-acento h-11 px-5 text-sm" disabled={enviando} onClick={enviar}>
            {enviando && <Loader2 className="h-4 w-4 animate-spin" />} Informar pago
          </button>
        </div>
      )}
      <button className="text-[13px] font-bold text-error" onClick={cancelar}>{textoCancelar}</button>
      {error && <Aviso tipo="error">{error}</Aviso>}
    </div>
  );
}
