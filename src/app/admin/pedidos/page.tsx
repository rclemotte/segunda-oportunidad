import { Inbox } from 'lucide-react';
import { requerirAdmin } from '@/lib/sesion';
import { fecha, gs } from '@/lib/format';
import { ESTADOS_EN_CURSO, ESTADOS_PEDIDO, nombreEnvio } from '@/lib/catalogo';
import { textoDireccion } from '@/lib/multienvios';
import { Semaforo } from '@/components/Semaforo';
import { linkWhatsapp } from '@/lib/whatsapp';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { Vacio } from '@/components/ui/Vacio';
import { BotonAccion } from '../Boton';
import { cancelarPedido, cancelarSinStock } from '../actions';

type Pedido = {
  id: string;
  estado: string;
  subtotal_gs: number;
  descuento_gs?: number;
  aporte_pasamanos_gs?: number;
  margen_gs?: number | null;
  envio_gs: number;
  /** Parte del envío que paga la tienda (Club, 0044) */
  envio_tienda_gs?: number;
  comision_gs: number;
  metodo_envio: string;
  guia: string | null;
  creado_en: string;
  estado_desde: string;
  horario_vendedor: string | null;
  horario_comprador: string | null;
  vendedor_id: string;
  vendedores: { alias: string; ciudad: string; vendedores_privado: { whatsapp: string; nombre_completo: string } | null } | null;
  compras: { numero: number; nombre_contacto: string; telefono: string; direccion: Record<string, string> } | null;
  pedido_items: { titulo: string; talle: string }[];
};

export default async function PedidosAdmin({ searchParams }: { searchParams: { ver?: string } }) {
  const { supabase } = await requerirAdmin();
  const estados = searchParams.ver === 'todos' ? [...ESTADOS_EN_CURSO, 'entregado', 'cancelado'] : ESTADOS_EN_CURSO;
  const { data } = await supabase
    .from('pedidos')
    .select('*, vendedores(alias, ciudad, vendedores_privado(whatsapp, nombre_completo)), compras(numero, nombre_contacto, telefono, direccion), pedido_items(titulo, talle)')
    .in('estado', estados)
    .order('creado_en', { ascending: false })
    .limit(100);
  const pedidos = (data ?? []) as unknown as Pedido[];

  return (
    <div className="space-y-3">
      <div className="flex gap-2 text-sm">
        <a href="/admin/pedidos" className={`chip ${searchParams.ver !== 'todos' ? 'chip-activo' : ''}`}>En curso</a>
        <a href="/admin/pedidos?ver=todos" className={`chip ${searchParams.ver === 'todos' ? 'chip-activo' : ''}`}>Todos</a>
      </div>
      {!pedidos.length && <Vacio icono={Inbox} titulo="No hay pedidos en curso" />}
      {pedidos.map((p) => {
        const e = ESTADOS_PEDIDO[p.estado];
        const dir = p.compras?.direccion ?? {};
        const wVend = linkWhatsapp(p.vendedores?.vendedores_privado?.whatsapp, `Hola! Vendiste en Pasamanos: ${p.pedido_items.map((i) => i.titulo).join(', ')}. Coordinemos el envío.`);
        const wComp = linkWhatsapp(p.compras?.telefono);
        return (
          <article key={p.id} className="tarjeta p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-extrabold text-violeta">
                Compra #{p.compras?.numero} · {p.pedido_items.map((i) => `${i.titulo} (${i.talle})`).join(', ')}
              </p>
              <span className="flex items-center gap-2">
                <Etiqueta tono={e?.tono}>{e?.nombre}</Etiqueta>
                {ESTADOS_EN_CURSO.includes(p.estado) && <Semaforo desde={p.estado_desde} />}
              </span>
            </div>
            <div className="mt-2 grid gap-3 text-sm md:grid-cols-3">
              <div>
                <p className="text-[12px] font-bold uppercase text-carbon-500">Vendedor</p>
                <p>{p.vendedores?.alias} ({p.vendedores?.vendedores_privado?.nombre_completo})</p>
                <p className="text-carbon-500">Despacha desde {p.vendedores?.ciudad}</p>
                {p.horario_vendedor && <p className="text-carbon-500">Retiro: {p.horario_vendedor}</p>}
                {wVend && <a href={wVend} target="_blank" rel="noreferrer" className="font-bold text-violeta underline">WhatsApp vendedor</a>}
              </div>
              <div>
                <p className="text-[12px] font-bold uppercase text-carbon-500">Comprador</p>
                <p>{p.compras?.nombre_contacto}</p>
                <p className="text-carbon-500">{nombreEnvio(p.metodo_envio)}: {textoDireccion(dir)}</p>
                {dir.referencia && <p className="text-carbon-500">Ref: {dir.referencia}</p>}
                {p.horario_comprador && <p className="text-carbon-500">Entrega: {p.horario_comprador}</p>}
                {wComp && <a href={wComp} target="_blank" rel="noreferrer" className="font-bold text-violeta underline">WhatsApp comprador</a>}
              </div>
              <div>
                <p className="text-[12px] font-bold uppercase text-carbon-500">Montos</p>
                <p>Prendas {gs(p.subtotal_gs)}{(p.descuento_gs ?? 0) > 0 && ` (con −${gs(p.descuento_gs!)} de descuento de la tienda)`} · envío {gs(p.envio_gs)}{(p.envio_tienda_gs ?? 0) > 0 && ` (${gs(p.envio_tienda_gs!)} lo paga la tienda por Club)`}</p>
                <p>Comisión {gs(p.comision_gs)} · al vendedor <b>{gs(p.subtotal_gs - p.comision_gs)}</b></p>
                {(p.aporte_pasamanos_gs ?? 0) > 0 && (
                  <p>
                    Aporte Pasamanos {gs(p.aporte_pasamanos_gs!)} · el comprador pagó {gs(p.subtotal_gs - p.aporte_pasamanos_gs!)} por las prendas
                    {p.margen_gs != null && <> · margen estimado {gs(p.margen_gs)}</>}
                  </p>
                )}
                <p className="text-carbon-500">{fecha(p.creado_en)}{p.guia && ` · guía ${p.guia}`}</p>
              </div>
            </div>
            {ESTADOS_EN_CURSO.includes(p.estado) && (
              <div className="mt-3 flex flex-wrap gap-2">
                <a href="/logistica" className="btn-secundario h-10 px-4 text-sm">Abrir en Logística</a>
                <BotonAccion accion={cancelarPedido} args={[p.id]} texto="Cancelar" clase="btn-peligro h-10 px-4 text-sm" confirmar="¿Cancelar este pedido? El reembolso al comprador se hace a mano." />
                <BotonAccion
                  accion={cancelarSinStock}
                  args={[p.id, p.vendedor_id]}
                  texto="Cancelar: no tenía la prenda (falta)"
                  clase="btn-peligro h-10 px-4 text-sm"
                  pedirTexto={`Se cancela el pedido y ${p.vendedores?.alias ?? 'el vendedor'} suma una falta (1 amonestación, 2 suspensión de 7 días, 3 suspensión definitiva). Nota para el vendedor (opcional):`}
                />
              </div>
            )}
          </article>
        );
      })}
    </div>
  );
}
