'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { rechazarPrenda } from '../actions';

/** Motivos frecuentes: el texto es lo que lee el vendedor (se puede ajustar antes de enviar). */
const MOTIVOS = [
  {
    corto: 'Varias prendas juntas',
    texto:
      'Publicaste varias prendas juntas en una sola publicación. En Pasamanos cada publicación tiene que ser de una prenda específica, con su talle, estado y precio. Volvé a publicar cada prenda por separado y la aprobamos.',
  },
  {
    corto: 'Fotos de internet',
    texto:
      'Las fotos parecen sacadas de internet o de un catálogo. Necesitamos fotos reales de la prenda que vendés. Sacale fotos vos y volvé a publicarla.',
  },
  {
    corto: 'Fotos poco claras',
    texto:
      'Las fotos no muestran bien la prenda (oscuras, borrosas o muy lejos). Volvé a publicarla con fotos claras, con buena luz y la prenda completa.',
  },
  {
    corto: 'No es ropa ni calzado',
    texto: 'Lo que publicaste no es ropa, calzado ni accesorio, que es lo que se vende en Pasamanos.',
  },
  {
    corto: 'Datos de contacto',
    texto:
      'La publicación tiene datos de contacto (teléfono, redes o similar). Por seguridad, todas las ventas pasan por Pasamanos. Volvé a publicarla sin esos datos.',
  },
  {
    corto: 'Ropa interior usada',
    texto: 'Por higiene no se permite vender ropa interior ni trajes de baño usados.',
  },
];

export function RechazarPrenda({ id, titulo }: { id: string; titulo: string }) {
  const [abierto, setAbierto] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [pendiente, start] = useTransition();
  const router = useRouter();

  if (!abierto) {
    return (
      <button type="button" className="btn-peligro h-8 px-3 text-[13px]" onClick={() => setAbierto(true)}>
        Rechazar
      </button>
    );
  }

  return (
    <div className="mt-2 w-full space-y-2 rounded-2xl bg-lavanda p-3">
      <p className="text-[13px] font-bold">¿Por qué rechazás «{titulo}»?</p>
      <div className="flex flex-wrap gap-1.5">
        {MOTIVOS.map((m) => (
          <button
            key={m.corto}
            type="button"
            className={`chip text-[12px] ${motivo === m.texto ? 'chip-activo' : ''}`}
            onClick={() => setMotivo(m.texto)}
          >
            {m.corto}
          </button>
        ))}
      </div>
      <textarea
        className="campo min-h-[96px] w-full text-[13px]"
        value={motivo}
        maxLength={600}
        onChange={(e) => setMotivo(e.target.value)}
        placeholder="Elegí un motivo o escribilo. Esto es lo que lee el vendedor."
      />
      <p className="text-[11px] text-carbon-500">La publicación deja de verse y el vendedor recibe este mensaje por email, en sus avisos y en Mis prendas.</p>
      <div className="flex gap-2">
        <button
          type="button"
          className="btn-peligro h-8 px-3 text-[13px]"
          disabled={pendiente || motivo.trim().length < 5}
          onClick={() =>
            start(async () => {
              const r = await rechazarPrenda(id, motivo.trim());
              if (r?.error) alert(r.error);
              else setAbierto(false);
              router.refresh();
            })
          }
        >
          {pendiente ? '…' : 'Rechazar y avisar'}
        </button>
        <button type="button" className="btn-secundario h-8 px-3 text-[13px]" onClick={() => setAbierto(false)}>
          Cancelar
        </button>
      </div>
    </div>
  );
}
