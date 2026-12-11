'use client';

import { useState, useTransition } from 'react';
import { CheckCircle2, MessageCircle } from 'lucide-react';
import { gs, haceCuanto } from '@/lib/format';
import { urlFoto } from '@/lib/storage';
import { linkWhatsapp } from '@/lib/whatsapp';
import { contactarCarrito } from '../actions';

export type CarritoAbandonado = {
  carrito_id: string;
  nombre: string;
  telefono: string | null;
  acepta_whatsapp: boolean;
  prendas: { id: string; titulo: string; precio_gs: number; foto: string | null; estado: string }[];
  valor_gs: number;
  actualizado_en: string;
  contactado_en: string | null;
  cupon: string | null;
};

function mensaje(c: CarritoAbandonado, sitio: string, cupon: string | null) {
  const disponibles = c.prendas.filter((p) => p.estado === 'activa');
  const nombre = (c.nombre || '').split(' ')[0];
  const lista = disponibles.slice(0, 3).map((p) => `• ${p.titulo}`).join('\n');
  return [
    `¡Hola${nombre ? ` ${nombre}` : ''}! Te escribimos de Pasamanos 💜`,
    `Dejaste ${disponibles.length === 1 ? 'una prenda' : `${disponibles.length} prendas`} en tu carrito y ${disponibles.length === 1 ? 'sigue disponible' : 'siguen disponibles'}:`,
    lista,
    cupon ? `Con el cupón *${cupon}* tenés un descuento extra para terminar tu compra.` : '',
    `Cada prenda es única: ${sitio}/carrito`,
    'Si no querés recibir estos avisos, respondé NO.',
  ]
    .filter(Boolean)
    .join('\n\n');
}

export function ListaCarritos({ lista, sitio, conCupon }: { lista: CarritoAbandonado[]; sitio: string; conCupon: boolean }) {
  const [hechos, setHechos] = useState<Record<string, string | null>>({});
  const [pendiente, start] = useTransition();
  if (!lista.length) return <p className="tarjeta p-5 text-sm text-carbon-500">No hay carritos abandonados para contactar.</p>;
  return (
    <ul className="space-y-3">
      {lista.map((c) => {
        const contactado = c.contactado_en || c.carrito_id in hechos;
        return (
          <li key={c.carrito_id} className="tarjeta flex flex-wrap items-center gap-3 p-4">
            <div className="flex -space-x-3">
              {c.prendas.slice(0, 3).map((p) => (
                <img key={p.id} src={urlFoto(p.foto)} alt="" className="h-14 w-11 rounded-lg border-2 border-white object-cover" />
              ))}
            </div>
            <div className="min-w-0 flex-1">
              <p className="font-bold">{c.nombre || 'Sin nombre'}</p>
              <p className="text-[12px] text-carbon-500">
                {c.prendas.length} {c.prendas.length === 1 ? 'prenda' : 'prendas'} · {gs(Number(c.valor_gs))} · sin cambios {haceCuanto(c.actualizado_en).replace('Publicado ', '').replace('recién', 'desde recién')}
                {c.cupon || hechos[c.carrito_id] ? ` · cupón ${c.cupon || hechos[c.carrito_id]}` : ''}
              </p>
            </div>
            {contactado && (
              <span className="flex items-center gap-1 text-[12px] font-bold text-ok">
                <CheckCircle2 className="h-4 w-4" /> Contactado
              </span>
            )}
            <button
              className="flex h-10 items-center gap-2 rounded-full bg-[#25D366] px-4 text-sm font-bold text-white disabled:opacity-60"
              disabled={pendiente}
              onClick={() => {
                // La ventana se abre ya (si no, el navegador la bloquea) y el link se completa con el cupón
                const w = window.open('', '_blank');
                start(async () => {
                  const r = await contactarCarrito(c.carrito_id, conCupon);
                  const cupon = r.cupon ?? c.cupon ?? null;
                  setHechos((h) => ({ ...h, [c.carrito_id]: cupon }));
                  const url = linkWhatsapp(c.telefono, mensaje(c, sitio, cupon));
                  if (w && url) w.location.href = url;
                  else if (url) window.location.href = url;
                });
              }}
            >
              <MessageCircle className="h-4 w-4" /> {contactado ? 'Escribir de nuevo' : 'Escribir por WhatsApp'}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
