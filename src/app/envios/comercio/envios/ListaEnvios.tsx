'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { fecha, gs } from '@/lib/format';
import { ESTADOS_ENVIO_PE, type EnvioPe } from '@/lib/enviosPropios';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { Aviso } from '@/components/ui/Aviso';
import { generarPago } from './actions';

export function ListaEnvios({ envios, horasCot }: { envios: EnvioPe[]; horasCot: number }) {
  const router = useRouter();
  const [sel, setSel] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [pagando, setPagando] = useState(false);
  const limite = Date.now() - horasCot * 3600_000;
  const pagable = (e: EnvioPe) => e.estado === 'cotizado' && !!e.tarifa_gs && !!e.cotizado_en && new Date(e.cotizado_en).getTime() > limite;
  const total = envios.filter((e) => sel.includes(e.id)).reduce((a, e) => a + (e.tarifa_gs ?? 0), 0);

  async function pagar() {
    setError('');
    setPagando(true);
    const r = await generarPago(sel);
    setPagando(false);
    if (r.error) return setError(r.error);
    router.push(`/envios/comercio/pagos?nuevo=${r.id}`);
  }

  return (
    <div className="space-y-3">
      {envios.some(pagable) && (
        <div className="tarjeta flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
          <span>
            {sel.length ? <><b>{sel.length}</b> {sel.length === 1 ? 'envío' : 'envíos'} · total <b>{gs(total)}</b></> : 'Elegí los envíos cotizados que querés pagar juntos.'}
          </span>
          <div className="flex gap-2">
            <button type="button" className="btn-secundario h-10 px-3 text-[13px]" onClick={() => setSel(sel.length ? [] : envios.filter(pagable).map((e) => e.id))}>
              {sel.length ? 'Ninguno' : 'Todos los cotizados'}
            </button>
            <button type="button" className="btn-acento h-10 px-4 text-[13px]" disabled={!sel.length || pagando} onClick={pagar}>
              {pagando ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Pagar por transferencia'}
            </button>
          </div>
        </div>
      )}
      {error && <Aviso tipo="error">{error}</Aviso>}
      {envios.map((e) => (
        <div key={e.id} className="tarjeta flex items-start gap-3 p-3 text-sm">
          {pagable(e) ? (
            <input type="checkbox" className="mt-1.5 h-5 w-5" checked={sel.includes(e.id)} onChange={(x) => setSel(x.target.checked ? [...sel, e.id] : sel.filter((y) => y !== e.id))} />
          ) : (
            <span className="w-5" />
          )}
          <Link href={`/envios/comercio/envios/${e.id}`} className="min-w-0 flex-1">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <p className="font-bold text-violeta">{e.codigo}{e.pedido_externo ? ` · pedido ${e.pedido_externo}` : ''}</p>
              <Etiqueta tono={ESTADOS_ENVIO_PE[e.estado].tono}>{ESTADOS_ENVIO_PE[e.estado].nombre}</Etiqueta>
            </div>
            <p>{e.dest_nombre} · {e.dest_ciudad || e.dest_direccion || 'sin dirección'}</p>
            <p className="text-carbon-500">
              Retiro {fecha(e.retiro_fecha)} · {e.contenido}
              {e.tarifa_gs ? ` · ${gs(e.tarifa_gs)} (${e.distancia_km} km${e.distancia_fuente === 'estimada' ? ' estimados' : ''})` : ''}
            </p>
            {e.estado === 'cotizado' && !pagable(e) && <p className="text-[12px] font-semibold text-alerta">La cotización venció o falta: abrilo para recotizar.</p>}
          </Link>
        </div>
      ))}
    </div>
  );
}
