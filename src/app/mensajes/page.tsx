import Link from 'next/link';
import { MessageCircle, Package } from 'lucide-react';
import { requerirSesion } from '@/lib/sesion';
import { urlFoto } from '@/lib/storage';
import { horaMensaje, type Conversacion } from '@/lib/chat';
import { Titulo } from '@/components/ui/Titulo';
import { Vacio } from '@/components/ui/Vacio';
import { ActivarNotificaciones } from '@/components/chat/ActivarNotificaciones';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Mensajes' };

/** Bandeja de mensajes (0086): consultas antes de comprar y chats de compras/ventas, lo más reciente primero. */
export default async function Mensajes({ searchParams }: { searchParams: { ver?: string } }) {
  const { supabase } = await requerirSesion('/mensajes');
  const { data, error } = await supabase.rpc('mis_conversaciones');
  if (error) console.error('mis_conversaciones', error.message);
  const todas = (data ?? []) as Conversacion[];
  const ver = searchParams.ver === 'compras' || searchParams.ver === 'ventas' ? searchParams.ver : 'todas';
  const lista = todas.filter((c) => ver === 'todas' || (ver === 'compras' ? c.rol === 'comprador' : c.rol === 'vendedor'));
  const sinLeer = (rol?: string) => todas.filter((c) => !rol || c.rol === rol).reduce((n, c) => n + c.no_leidos, 0);
  const hayVentas = todas.some((c) => c.rol === 'vendedor');

  return (
    <div className="contenedor max-w-2xl pt-4 md:pt-8">
      <Titulo titulo="Mensajes" subtitulo="Tus consultas y los chats de tus compras y ventas" volver="/cuenta" />
      <ActivarNotificaciones />
      {hayVentas && (
        <div className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1">
          {[
            ['todas', 'Todos', sinLeer()],
            ['compras', 'Comprando', sinLeer('comprador')],
            ['ventas', 'Vendiendo', sinLeer('vendedor')],
          ].map(([k, label, n]) => (
            <Link key={k} href={k === 'todas' ? '/mensajes' : `/mensajes?ver=${k}`} className={`chip shrink-0 ${ver === k ? 'chip-activo' : ''}`}>
              {label}
              {Number(n) > 0 && <span className="ml-1 rounded-full bg-lima px-1.5 text-[11px] font-extrabold text-tinta">{n}</span>}
            </Link>
          ))}
        </div>
      )}
      {!lista.length ? (
        <Vacio
          icono={MessageCircle}
          titulo="Todavía no tenés mensajes"
          texto="En cada prenda podés tocar “Preguntar al vendedor” para sacarte las dudas antes de comprar."
          accion={{ href: '/buscar', label: 'Explorar prendas' }}
        />
      ) : (
        <ul className="space-y-2">
          {lista.map((c) => (
            <li key={`${c.tipo}-${c.id}`}>
              <Link href={c.ruta} className={`tarjeta flex items-center gap-3 p-3 ${c.no_leidos ? 'ring-2 ring-lila' : ''}`}>
                <span className="relative h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-lavanda">
                  {c.foto ? (
                    <img src={urlFoto(c.foto)} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <Package className="m-4 h-6 w-6 text-violeta" />
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline gap-2">
                    <span className="truncate font-bold text-tinta">{c.con_quien}</span>
                    <span className="shrink-0 rounded-md bg-lavanda px-1.5 text-[10px] font-bold text-violeta">
                      {c.tipo === 'pedido' ? (c.rol === 'comprador' ? 'Compra' : 'Venta') : c.rol === 'comprador' ? 'Consulta' : 'Te consultan'}
                    </span>
                    <span className="ml-auto shrink-0 text-[11px] text-carbon-500">{horaMensaje(c.ultimo_en)}</span>
                  </span>
                  <span className="block truncate text-[12px] text-carbon-500">{c.titulo}</span>
                  <span className={`block truncate text-[13px] ${c.no_leidos ? 'font-bold text-carbon' : 'text-carbon-500'}`}>
                    {c.estado !== 'abierta' && <span className="mr-1 text-[11px] font-semibold text-carbon-300">[cerrada]</span>}
                    {c.ultimo_texto}
                  </span>
                </span>
                {c.no_leidos > 0 && (
                  <span className="grid h-6 min-w-[24px] place-items-center rounded-full bg-lima px-1.5 text-[12px] font-extrabold text-tinta">{c.no_leidos}</span>
                )}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
