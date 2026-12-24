'use client';

import { useMemo, useState } from 'react';
import { Users } from 'lucide-react';
import { primerNombre, type ClienteCrm } from '@/lib/clientes';
import { linkWhatsapp } from '@/lib/whatsapp';
import { Chips } from '@/components/ui/Selectores';
import { Vacio } from '@/components/ui/Vacio';
import { BotonWhatsapp } from '../BotonWhatsapp';

const DIA = 86400_000;
const contar = (listas: string[][]) => {
  const n = new Map<string, number>();
  for (const l of listas) for (const x of l) n.set(x, (n.get(x) ?? 0) + 1);
  return Array.from(n).sort((a, b) => b[1] - a[1]).map(([v]) => v);
};

export function Promocion({ clientes, fuera, tienda, enlace }: { clientes: ClienteCrm[]; fuera: number; tienda: string; enlace: string }) {
  const [quienes, setQuienes] = useState('todos');
  const [talle, setTalle] = useState('');
  const [gusto, setGusto] = useState('');
  const [mensaje, setMensaje] = useState(`Hola {nombre}, te escribimos de ${tienda}. Tenemos novedades que te pueden gustar.${enlace ? ` Miralas acá: ${enlace}` : ''}`);
  const talles = useMemo(() => contar(clientes.map((c) => [...c.talles_ropa, ...c.talles_calzado])), [clientes]);
  const gustos = useMemo(() => contar(clientes.map((c) => c.preferencias)), [clientes]);
  const lista = clientes.filter(
    (c) => (quienes === 'todos' || (quienes === 'inactivos' ? c.inactivo : c.compras > 1)) && (!talle || c.talles_ropa.includes(talle) || c.talles_calzado.includes(talle)) && (!gusto || c.preferencias.includes(gusto)),
  );
  if (!clientes.length) return <Vacio icono={Users} titulo="Todavía no hay a quién escribirle" texto="Cargá el WhatsApp de tus clientes en su ficha." accion={{ href: '/vender/clientes', label: 'Ver clientes' }} />;

  return (
    <div className="space-y-4">
      <div>
        <span className="etiqueta-campo -mb-1">¿A quiénes?</span>
        <Chips etiqueta="A quiénes" opciones={[{ v: 'todos', label: 'Todos' }, { v: 'fieles', label: 'Los que volvieron' }, { v: 'inactivos', label: 'Sin comprar hace 60 días' }]} valor={quienes} elegir={setQuienes} />
      </div>
      {(talles.length > 0 || gustos.length > 0) && (
        <div className="grid grid-cols-2 gap-2">
          <Elegir titulo="Talle" todos="Cualquiera" opciones={talles} valor={talle} cambiar={setTalle} />
          <Elegir titulo="Qué le gusta" todos="Todo" opciones={gustos} valor={gusto} cambiar={setGusto} />
        </div>
      )}
      <label className="block">
        <span className="etiqueta-campo">Mensaje</span>
        <textarea className="campo h-32 py-3 text-[16px]" value={mensaje} maxLength={700} onChange={(e) => setMensaje(e.target.value)} />
        <span className="mt-1 block text-[12px] text-carbon-500">Donde dice {'{nombre}'} va el nombre de cada uno.</span>
      </label>
      <section aria-labelledby="lista">
        <h2 id="lista" className="text-[16px] font-extrabold text-tinta">{lista.length === 1 ? '1 cliente' : `${lista.length} clientes`}</h2>
        <p className="mb-2 text-[12.5px] text-carbon-500">Tocá Enviar y WhatsApp se abre con el mensaje escrito.{fuera > 0 && ` No aparecen ${fuera} sin celular o que no quieren promociones.`}</p>
        {lista.length > 0 && (
          <ul className="tarjeta divide-y divide-violeta-100 px-3.5">
            {lista.map((c) => {
              const dias = c.contactado_en ? Math.floor((Date.now() - new Date(c.contactado_en).getTime()) / DIA) : null;
              return (
                <li key={c.id} className="flex items-center gap-3 py-2.5">
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 text-[14px] font-bold leading-tight text-tinta">{c.nombre}</span>
                    <span className="block text-[12px] leading-snug text-carbon-500">{dias !== null && dias < 30 ? (dias === 0 ? 'Le escribiste hoy' : `Le escribiste hace ${dias} ${dias === 1 ? 'día' : 'días'}`) : [...c.talles_ropa, ...c.talles_calzado, ...c.preferencias].slice(0, 4).join(', ') || 'Sin gustos cargados'}</span>
                  </span>
                  <BotonWhatsapp href={linkWhatsapp(c.telefono, mensaje.replaceAll('{nombre}', primerNombre(c.nombre)))!} clienteId={c.id} motivo="promo" texto="Enviar" hecho={dias === 0} />
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

function Elegir({ titulo, todos, opciones, valor, cambiar }: { titulo: string; todos: string; opciones: string[]; valor: string; cambiar: (v: string) => void }) {
  return (
    <label className="min-w-0">
      <span className="etiqueta-campo">{titulo}</span>
      <select className="campo min-w-0 text-[16px]" value={valor} onChange={(e) => cambiar(e.target.value)}>
        <option value="">{todos}</option>
        {opciones.map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
    </label>
  );
}
