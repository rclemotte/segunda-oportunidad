'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Camera, Loader2 } from 'lucide-react';
import { crearClienteNavegador } from '@/lib/supabase/client';
import { comprimirImagen, idAleatorio } from '@/lib/imagen';
import { Aviso } from '@/components/ui/Aviso';
import { confirmarRecepcionLote, reclamarLote } from '../actions';

const TIPOS = [
  { v: 'faltante', t: 'Faltan prendas' },
  { v: 'mercaderia_distinta', t: 'Llegó otra mercadería (marcas, talles o modelos distintos)' },
  { v: 'danado', t: 'Llegaron prendas dañadas o en mal estado' },
  { v: 'otro', t: 'Otro problema' },
];

export function Recepcion({ pedidoId, entregado, usuarioId, unidades }: { pedidoId: string; entregado: boolean; usuarioId: string; unidades: number }) {
  const router = useRouter();
  const [reclamo, setReclamo] = useState(false);
  const [tipo, setTipo] = useState('faltante');
  const [faltan, setFaltan] = useState('');
  const [nota, setNota] = useState('');
  const [fotos, setFotos] = useState<File[]>([]);
  const [error, setError] = useState('');
  const [p, start] = useTransition();

  const recibido = () => start(async () => {
    setError('');
    const r = await confirmarRecepcionLote(pedidoId, true, '');
    if (r.error) return setError(r.error);
    router.refresh();
  });

  const reclamar = () => start(async () => {
    setError('');
    try {
      const supabase = crearClienteNavegador();
      const rutas: string[] = [];
      for (const f of fotos.slice(0, 6)) {
        const ruta = `${usuarioId}/reclamo-${idAleatorio()}.jpg`;
        const { error: e } = await supabase.storage.from('envios').upload(ruta, await comprimirImagen(f, 1600, 0.82), { contentType: 'image/jpeg' });
        if (e) throw new Error('No pudimos subir la foto: ' + e.message);
        rutas.push(ruta);
      }
      const r = await reclamarLote({ id: pedidoId, tipo, nota, unidades: tipo === 'faltante' ? Number(faltan) || 0 : 0, evidencias: rutas });
      if (r.error) throw new Error(r.error);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Algo salió mal');
    }
  });

  return (
    <div className="space-y-2 rounded-2xl bg-fondo p-3">
      <p>{entregado ? 'Revisá el pedido contra la lista de "Qué incluye" y contanos cómo llegó.' : '¿Ya te llegó? Confirmalo cuando lo tengas.'}</p>
      {reclamo ? (
        <div className="space-y-3">
          <label className="block"><span className="etiqueta-campo">¿Qué pasó?</span>
            <select className="campo" value={tipo} onChange={(e) => setTipo(e.target.value)}>
              {TIPOS.map((t) => <option key={t.v} value={t.v}>{t.t}</option>)}
            </select>
          </label>
          {tipo === 'faltante' && (
            <label className="block"><span className="etiqueta-campo">¿Cuántas prendas faltan? (de {unidades})</span>
              <input className="campo" inputMode="numeric" value={faltan} onChange={(e) => setFaltan(e.target.value.replace(/\D/g, ''))} />
            </label>
          )}
          <textarea className="campo min-h-[80px]" maxLength={500} placeholder="Contanos el detalle: qué falta o qué llegó mal (marcas, talles, fallas…)" value={nota} onChange={(e) => setNota(e.target.value)} />
          <label className="btn-secundario h-11 cursor-pointer px-4 text-sm">
            <Camera className="h-4 w-4" /> {fotos.length ? `${fotos.length} foto(s)` : 'Agregar fotos (ayudan a resolver más rápido)'}
            <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => setFotos(Array.from(e.target.files ?? []))} />
          </label>
          <div className="flex flex-wrap gap-2">
            <button className="btn-primario h-10 px-4 text-sm" disabled={p} onClick={reclamar}>{p && <Loader2 className="h-4 w-4 animate-spin" />} Enviar reclamo</button>
            <button className="btn-secundario h-10 px-4 text-sm" onClick={() => setReclamo(false)}>Volver</button>
          </div>
          <p className="text-[12px] text-carbon-500">Mientras revisamos tu reclamo, el pago al proveedor queda retenido.</p>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button className="btn-acento h-10 px-4 text-sm" disabled={p} onClick={recibido}>{p && <Loader2 className="h-4 w-4 animate-spin" />} Lo recibí bien</button>
          <button className="btn-secundario h-10 px-4 text-sm" onClick={() => setReclamo(true)}>Tengo un problema</button>
        </div>
      )}
      {error && <Aviso tipo="error">{error}</Aviso>}
    </div>
  );
}
