'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { SEMAFORO_MIN } from '@/lib/catalogo';

/** Minutos desde que el pedido entró al paso actual, con color: verde < 5, amarillo 5 a 10, rojo > 10. */
export function Semaforo({ desde, etiqueta = 'en este paso' }: { desde: string; etiqueta?: string }) {
  const [ahora, setAhora] = useState<number | null>(null);
  useEffect(() => {
    setAhora(Date.now());
    const t = setInterval(() => setAhora(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  if (ahora === null) return <span className="inline-block h-7 w-24" />;

  const min = Math.max(0, Math.floor((ahora - new Date(desde).getTime()) / 60_000));
  const color = min >= SEMAFORO_MIN.rojo ? 'rojo' : min >= SEMAFORO_MIN.amarillo ? 'amarillo' : 'verde';
  const estilos = {
    verde: 'bg-ok-bg text-ok',
    amarillo: 'bg-alerta-bg text-alerta',
    rojo: 'bg-error-bg text-error',
  }[color];
  const punto = { verde: 'bg-ok', amarillo: 'bg-alerta', rojo: 'bg-error animate-pulse' }[color];

  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-bold ${estilos}`} title={`Máximo ${SEMAFORO_MIN.rojo} minutos por paso`}>
      <span className={`h-2.5 w-2.5 rounded-full ${punto}`} />
      {tiempo(min)} {etiqueta}
    </span>
  );
}

function tiempo(min: number) {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} h ${min % 60} min`;
  return `${Math.floor(h / 24)} d ${h % 24} h`;
}

/** Recarga la página cada tanto para que la bandeja muestre los pedidos nuevos. */
export function AutoRefresco({ segundos = 60 }: { segundos?: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => router.refresh(), segundos * 1000);
    return () => clearInterval(t);
  }, [router, segundos]);
  return null;
}
