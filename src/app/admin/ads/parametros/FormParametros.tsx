'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { Aviso } from '@/components/ui/Aviso';
import { guardarParametros } from '../actions';

const CAMPOS: { k: string; n: string; ayuda: string }[] = [
  { k: 'ads_desc_emprende_pct', n: 'Descuento plan Habitual (%)', ayuda: 'Sobre el precio de cada campaña.' },
  { k: 'ads_desc_pro_pct', n: 'Descuento plan Profesional (%)', ayuda: 'También para Business.' },
  { k: 'ads_reserva_pago_horas', n: 'Reserva esperando el pago (horas)', ayuda: 'Después el lugar se libera.' },
  { k: 'ads_max_dias', n: 'Duración máxima (días)', ayuda: 'De una campaña.' },
  { k: 'ads_anticipacion_max_dias', n: 'Reservar hasta (días adelante)', ayuda: '' },
  { k: 'ads_patrocinados_cada', n: 'Un patrocinado cada (productos)', ayuda: 'En portada, Explorar y búsqueda: el primero en el 2º lugar y después uno cada tantos.' },
  { k: 'ads_frecuencia_dia', n: 'Veces por día por persona', ayuda: 'Tope por campaña. Lo cuenta el navegador de cada persona (sin guardar datos). 0 = sin tope.' },
  { k: 'ads_aviso_renovar_dias', n: 'Avisar renovación (días antes)', ayuda: 'Las renovaciones no son automáticas.' },
  { k: 'ads_rechazo_extiende_horas', n: 'Comprobante rechazado: guardar lugar (horas)', ayuda: 'Tiempo extra para subir uno nuevo.' },
  { k: 'ads_clic_repetido_horas', n: 'Antifraude: clic repetido (horas)', ayuda: 'Mismo anuncio y navegador: un clic válido cada tantas horas.' },
  { k: 'ads_clics_max_hora', n: 'Antifraude: clics por hora', ayuda: 'Desde un mismo navegador; los de más son inválidos.' },
  { k: 'ads_impresion_repetida_min', n: 'Impresión repetida (minutos)', ayuda: 'La misma persona viendo el mismo anuncio cuenta una vez cada tantos minutos.' },
];

export function FormParametros({ ajustes }: { ajustes: Record<string, number> }) {
  const router = useRouter();
  const [a, setA] = useState(ajustes);
  const [error, setError] = useState('');
  const [ok, setOk] = useState(false);
  const [guardando, setGuardando] = useState(false);

  async function guardar() {
    setError('');
    setOk(false);
    setGuardando(true);
    const r = await guardarParametros(a);
    setGuardando(false);
    if (r.error) return setError(r.error);
    setOk(true);
    router.refresh();
  }

  return (
    <section className="tarjeta space-y-4 p-5">
      <label className="flex items-start gap-2 rounded-2xl bg-lavanda/50 p-3 text-sm">
        <input type="checkbox" className="mt-1" checked={(a.ads_activo ?? 1) !== 0} onChange={(e) => setA({ ...a, ads_activo: e.target.checked ? 1 : 0 })} />
        <span><b>Pasamanos Ads activo</b>: si lo apagás, nadie puede crear ni enviar campañas nuevas. Lo ya contratado sigue.</span>
      </label>
      <label className="flex items-start gap-2 rounded-2xl bg-lavanda/50 p-3 text-sm">
        <input type="checkbox" className="mt-1" checked={(a.ads_mostrar ?? 1) !== 0} onChange={(e) => setA({ ...a, ads_mostrar: e.target.checked ? 1 : 0 })} />
        <span><b>Mostrar anuncios en la app</b>: interruptor de emergencia. Si lo apagás no se muestra ningún anuncio, ni los ya pagados (los días no se recuperan solos).</span>
      </label>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {CAMPOS.map((x) => (
          <label key={x.k}>
            <span className="etiqueta-campo">{x.n}</span>
            <input className="campo" inputMode="numeric" defaultValue={a[x.k] ?? 0} onChange={(e) => setA({ ...a, [x.k]: Number(e.target.value.replace(/[^\d.]/g, '')) || 0 })} />
            <span className="text-[11px] text-carbon-500">{x.ayuda}</span>
          </label>
        ))}
      </div>
      <Aviso tipo="info">CPM y CPC están preparados pero apagados: por ahora todas las campañas se cobran por duración.</Aviso>
      {error && <Aviso tipo="error">{error}</Aviso>}
      {ok && <Aviso tipo="ok">Guardado.</Aviso>}
      <button className="btn-primario h-11 px-8" onClick={guardar} disabled={guardando}>
        {guardando ? <Loader2 className="h-5 w-5 animate-spin" /> : 'Guardar'}
      </button>
    </section>
  );
}
