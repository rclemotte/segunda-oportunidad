'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { MessageCircle, Pencil, Plus, Truck } from 'lucide-react';
import type { Proveedor } from '@/lib/compras';
import { gs } from '@/lib/format';
import { linkWhatsapp } from '@/lib/whatsapp';
import { Hoja } from '@/components/ui/Hoja';
import { Buscador } from '@/components/ui/Selectores';
import { Vacio } from '@/components/ui/Vacio';
import { FormProveedor } from '../FormProveedor';

export type FilaProveedor = Proveedor & { compras: number; comprado: number; debe: number };

export function ListaProveedores({ proveedores }: { proveedores: FilaProveedor[] }) {
  const router = useRouter();
  const [q, setQ] = useState('');
  const [editar, setEditar] = useState<Proveedor | 'nuevo' | null>(null);
  const t = q.trim().toLowerCase();
  const lista = proveedores.filter((p) => !t || `${p.nombre} ${p.telefono} ${p.ruc}`.toLowerCase().includes(t));
  return (
    <>
      <button type="button" className="btn-primario mb-3 w-full" onClick={() => setEditar('nuevo')}><Plus className="h-5 w-5" /> Agregar proveedor</button>
      {proveedores.length > 5 && <div className="mb-3"><Buscador valor={q} cambiar={setQ} texto="Buscar proveedor" /></div>}
      {lista.length ? (
        <ul className="tarjeta divide-y divide-violeta-100 px-3.5">
          {lista.map((p) => {
            const w = linkWhatsapp(p.telefono);
            return (
              <li key={p.id} className="flex items-center gap-1 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[14.5px] font-bold text-tinta">{p.nombre}</p>
                  <p className="truncate text-[12px] text-carbon-500">{p.telefono || 'Sin teléfono'} · {p.compras ? `${p.compras} ${p.compras === 1 ? 'compra' : 'compras'} por ${gs(p.comprado)}` : 'sin compras'}</p>
                  {p.debe > 0 && <p className="text-[12px] font-bold text-alerta">Le debés {gs(p.debe)}</p>}
                </div>
                {w && <a href={w} target="_blank" rel="noreferrer" className="grid h-11 w-11 shrink-0 place-items-center text-violeta" aria-label={`Escribir a ${p.nombre} por WhatsApp`}><MessageCircle className="h-5 w-5" /></a>}
                <button type="button" className="grid h-11 w-11 shrink-0 place-items-center text-violeta" onClick={() => setEditar(p)} aria-label={`Editar ${p.nombre}`}><Pencil className="h-5 w-5" /></button>
              </li>
            );
          })}
        </ul>
      ) : (
        <Vacio icono={Truck} titulo={proveedores.length ? 'Ningún proveedor coincide' : 'Todavía no cargaste proveedores'} />
      )}
      <Hoja titulo={editar === 'nuevo' ? 'Nuevo proveedor' : 'Editar proveedor'} abierta={!!editar} cerrar={() => setEditar(null)}>
        <FormProveedor inicial={editar && editar !== 'nuevo' ? editar : undefined} listo={() => { setEditar(null); router.refresh(); }} />
      </Hoja>
    </>
  );
}
