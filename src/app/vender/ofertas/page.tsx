import Link from 'next/link';
import { BadgePercent } from 'lucide-react';
import { requerirSesion } from '@/lib/sesion';
import { fechaHora, gs } from '@/lib/format';
import { urlFoto } from '@/lib/storage';
import { ESTADOS_OFERTA, estadoOferta, tiempoRestante, type Oferta } from '@/lib/ofertas';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { Titulo } from '@/components/ui/Titulo';
import { Vacio } from '@/components/ui/Vacio';
import { Aviso } from '@/components/ui/Aviso';
import { ResponderOferta } from './ResponderOferta';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Ofertas recibidas' };

type Fila = Oferta & { prendas: { titulo: string; talle: string; fotos: string[]; precio_gs: number; estado: string } | null };

export default async function OfertasRecibidas() {
  const { supabase, user } = await requerirSesion('/vender/ofertas');
  const { data } = await supabase
    .from('ofertas')
    .select('*, prendas(titulo, talle, fotos, precio_gs, estado)')
    .eq('vendedor_id', user.id)
    .order('creado_en', { ascending: false })
    .limit(100);
  const lista = (data ?? []) as Fila[];
  const pendientes = lista.filter((o) => estadoOferta(o) === 'pendiente');
  const resto = lista.filter((o) => estadoOferta(o) !== 'pendiente');

  return (
    <div className="contenedor max-w-3xl pt-4 md:pt-8">
      <Titulo titulo="Ofertas recibidas" subtitulo="Los compradores te proponen un precio; vos decidís" volver="/vender" />

      {!lista.length ? (
        <Vacio
          icono={BadgePercent}
          titulo="Todavía no recibiste ofertas"
          texto="Cuando alguien te ofrezca un precio por una prenda, aparece acá para que la aceptes o la rechaces."
          accion={{ href: '/vender/prendas', label: 'Ver mis prendas' }}
        />
      ) : (
        <>
          <div className="mb-4">
            <Aviso>
              Tenés <b>48 horas</b> para responder. Si aceptás, el comprador tiene <b>24 horas</b> para pagar a ese precio; mientras tanto la prenda sigue a la venta al precio publicado.
            </Aviso>
          </div>

          <h2 className="mb-3 text-lg font-extrabold text-violeta">Para responder ({pendientes.length})</h2>
          {pendientes.length ? (
            <ul className="space-y-3">
              {pendientes.map((o) => (
                <li key={o.id} className="tarjeta p-4">
                  <Cabecera o={o} />
                  {o.mensaje && <p className="mt-2 rounded-xl bg-lavanda/60 px-3 py-2 text-[13px] text-carbon">“{o.mensaje}”</p>}
                  <p className="mt-2 text-[12px] text-carbon-500">Vence en {tiempoRestante(o.vence_en)}</p>
                  {o.prendas?.estado === 'activa' ? (
                    <ResponderOferta id={o.id} monto={o.monto_gs} />
                  ) : (
                    <p className="mt-2 text-[13px] text-carbon-500">La prenda no está activa: activala para poder aceptar.</p>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="tarjeta p-4 text-sm text-carbon-500">No tenés ofertas esperando respuesta.</p>
          )}

          {resto.length > 0 && (
            <>
              <h2 className="mb-3 mt-8 text-lg font-extrabold text-violeta">Historial</h2>
              <ul className="space-y-3">
                {resto.map((o) => (
                  <li key={o.id} className="tarjeta p-4">
                    <Cabecera o={o} />
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </div>
  );
}

function Cabecera({ o }: { o: Fila }) {
  const e = ESTADOS_OFERTA[estadoOferta(o)];
  const descuento = Math.round((1 - o.monto_gs / o.precio_publicado_gs) * 100);
  return (
    <div className="flex items-start gap-3">
      <Link href={`/prenda/${o.prenda_id}`} className="h-16 w-14 shrink-0 overflow-hidden rounded-xl bg-lavanda">
        <img src={urlFoto(o.prendas?.fotos?.[0])} alt="" className="h-full w-full object-cover" />
      </Link>
      <div className="min-w-0 flex-1">
        <p className="truncate font-bold">{o.prendas?.titulo ?? 'Prenda'}</p>
        <p className="text-sm">
          <span className="font-extrabold text-violeta">{gs(o.monto_gs)}</span>{' '}
          <span className="text-[12px] text-carbon-500">
            de {gs(o.precio_publicado_gs)} publicado (−{descuento}%)
          </span>
        </p>
        <p className="text-[12px] text-carbon-500">{fechaHora(o.creado_en)}</p>
      </div>
      <Etiqueta tono={e.tono}>{e.nombre}</Etiqueta>
    </div>
  );
}
