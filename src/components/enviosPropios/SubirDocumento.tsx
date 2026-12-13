'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { FileUp, Loader2 } from 'lucide-react';
import { crearClienteNavegador } from '@/lib/supabase/client';
import { comprimirImagen, idAleatorio } from '@/lib/imagen';
import { fecha } from '@/lib/format';
import { ESTADOS_DOC, diasParaVencer, type DocLogistica, type DocRequerido } from '@/lib/enviosPropios';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { cargarDocumento } from '@/app/envios/actions';

/** Una fila por documento pedido: estado del actual y botón para subir uno nuevo. */
export function SubirDocumento({
  req,
  actual,
  usuarioId,
  duenoId,
}: {
  req: DocRequerido;
  actual?: DocLogistica;
  usuarioId: string;
  duenoId: string;
}) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const [archivos, setArchivos] = useState<File[]>([]);
  const [vence, setVence] = useState('');
  const [numero, setNumero] = useState('');
  const [error, setError] = useState('');
  const [subiendo, setSubiendo] = useState(false);
  const dias = diasParaVencer(actual?.vence ?? null);

  async function enviar() {
    setError('');
    if (!archivos.length) return setError('Elegí al menos una foto o PDF.');
    if (req.con_vencimiento && !vence) return setError('Indicá la fecha de vencimiento.');
    setSubiendo(true);
    try {
      const supabase = crearClienteNavegador();
      const rutas: string[] = [];
      for (const a of archivos.slice(0, 4)) {
        const pdf = a.type === 'application/pdf';
        const blob = pdf ? a : await comprimirImagen(a, 1800, 0.85);
        const ruta = `${usuarioId}/envios/${req.tipo}-${idAleatorio()}.${pdf ? 'pdf' : 'jpg'}`;
        const { error } = await supabase.storage.from('documentos').upload(ruta, blob, { contentType: pdf ? 'application/pdf' : 'image/jpeg' });
        if (error) throw new Error('No pudimos subir el archivo: ' + error.message);
        rutas.push(ruta);
      }
      const r = await cargarDocumento({ dueno: req.dueno, duenoId, tipo: req.tipo, archivos: rutas, numero, vence: vence || null });
      if (r.error) throw new Error(r.error);
      setAbierto(false);
      setArchivos([]);
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSubiendo(false);
    }
  }

  return (
    <div className="rounded-2xl border border-carbon/10 p-3 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-bold text-violeta">
            {req.nombre} {req.obligatorio ? '' : <span className="font-normal text-carbon-500">(opcional)</span>}
          </p>
          {req.ayuda && <p className="text-[12px] text-carbon-500">{req.ayuda}</p>}
          {actual?.vence && (
            <p className={`text-[12px] ${dias != null && dias < 15 ? 'font-semibold text-error' : 'text-carbon-500'}`}>
              Vence el {fecha(actual.vence)}{dias != null && dias >= 0 && dias < 15 ? ` (faltan ${dias} días)` : ''}
            </p>
          )}
          {actual?.estado === 'rechazado' && actual.motivo && <p className="text-[12px] font-semibold text-error">Motivo: {actual.motivo}</p>}
        </div>
        <div className="flex items-center gap-2">
          {actual ? <Etiqueta tono={ESTADOS_DOC[actual.estado].tono}>{ESTADOS_DOC[actual.estado].nombre}</Etiqueta> : <Etiqueta tono={req.obligatorio ? 'alerta' : 'gris'}>Falta</Etiqueta>}
          {!abierto && (
            <button type="button" className="btn-secundario h-9 px-3 text-[13px]" onClick={() => setAbierto(true)}>
              <FileUp className="h-4 w-4" /> {actual ? 'Reemplazar' : 'Subir'}
            </button>
          )}
        </div>
      </div>
      {abierto && (
        <div className="mt-3 grid gap-2 sm:grid-cols-3">
          <label className="sm:col-span-3">
            <span className="etiqueta-campo">Fotos o PDF (hasta 4)</span>
            <input
              type="file"
              accept="image/*,application/pdf"
              multiple
              className="campo h-auto py-2"
              onChange={(e) => setArchivos(Array.from(e.target.files ?? []))}
            />
          </label>
          <label>
            <span className="etiqueta-campo">Número (opcional)</span>
            <input className="campo" value={numero} onChange={(e) => setNumero(e.target.value)} maxLength={40} />
          </label>
          {req.con_vencimiento && (
            <label>
              <span className="etiqueta-campo">Vence el *</span>
              <input className="campo" type="date" value={vence} onChange={(e) => setVence(e.target.value)} />
            </label>
          )}
          <div className="flex items-end gap-2">
            <button type="button" className="btn-primario h-11 px-4 text-sm" onClick={enviar} disabled={subiendo}>
              {subiendo ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Enviar a revisión'}
            </button>
            <button type="button" className="h-11 px-2 text-sm text-carbon-500" onClick={() => setAbierto(false)}>Cancelar</button>
          </div>
          {error && <p className="text-[12px] font-semibold text-error sm:col-span-3">{error}</p>}
        </div>
      )}
    </div>
  );
}
