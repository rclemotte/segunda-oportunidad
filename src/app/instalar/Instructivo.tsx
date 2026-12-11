'use client';

import { useEffect, useState } from 'react';
import { CheckCircle2, Download } from 'lucide-react';
import { PasosInstalar, detectarPlataforma, useEventoInstalar, yaInstalada, type Plataforma } from '@/components/InstalarApp';

export function Instructivo() {
  const [plataforma, setPlataforma] = useState<Plataforma>('android');
  const [instalada, setInstalada] = useState(false);
  const { puedeInstalar, instalar } = useEventoInstalar();

  useEffect(() => {
    const p = detectarPlataforma();
    setPlataforma(p === 'otro' ? 'android' : p);
    setInstalada(yaInstalada());
  }, []);

  if (instalada) {
    return (
      <p className="mt-6 flex items-center gap-2 rounded-2xl bg-ok-bg p-4 text-sm font-semibold text-ok">
        <CheckCircle2 className="h-5 w-5" /> Ya estás usando la app instalada.
      </p>
    );
  }

  return (
    <div className="mt-6 space-y-4">
      {puedeInstalar && (
        <button className="btn-primario w-full" onClick={() => instalar()}>
          <Download className="h-5 w-5" /> Instalar la app
        </button>
      )}
      <div className="flex gap-2 rounded-full bg-lavanda p-1 text-sm font-bold">
        {(['android', 'ios'] as const).map((p) => (
          <button key={p} className={`flex-1 rounded-full py-2 ${plataforma === p ? 'bg-white text-violeta shadow-tarjeta' : 'text-carbon-500'}`} onClick={() => setPlataforma(p)}>
            {p === 'ios' ? 'iPhone' : 'Android'}
          </button>
        ))}
      </div>
      <section className="tarjeta p-5">
        <PasosInstalar plataforma={plataforma} />
      </section>
      <p className="text-[12px] text-carbon-500">
        {plataforma === 'ios'
          ? 'En iPhone se instala desde Safari. Si abriste el enlace desde WhatsApp o Instagram, tocá "Abrir en Safari" primero.'
          : 'Si abriste el enlace desde WhatsApp o Instagram, tocá ⋮ y "Abrir en Chrome" primero.'}
      </p>
    </div>
  );
}
