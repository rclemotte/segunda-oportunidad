import Link from 'next/link';
import { Inbox } from 'lucide-react';
import { requerirLogistica } from '@/lib/sesion';
import { ESTADOS_EN_CURSO, PASOS_LOGISTICA, SEMAFORO_MIN } from '@/lib/catalogo';
import { Vacio } from '@/components/ui/Vacio';
import { AutoRefresco } from '@/components/Semaforo';
import { TarjetaLogistica } from './TarjetaLogistica';
import type { PedidoLogistica } from './tipos';
import { firmarEvidencias, sitioPublico } from '@/lib/entregasServidor';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Logística' };

export default async function Logistica({ searchParams }: { searchParams: { paso?: string } }) {
  const { supabase } = await requerirLogistica();
  const verEntregados = searchParams.paso === 'entregados';
  const { data, error } = await supabase.rpc('pedidos_logistica', {
    p_estados: verEntregados ? ['entregado'] : ESTADOS_EN_CURSO,
  });
  const todos = (data ?? []) as PedidoLogistica[];
  const paso = PASOS_LOGISTICA.find((p) => p.estado === searchParams.paso);
  const verEntregas = searchParams.paso === 'entrega';
  const conEntrega = todos.filter((p) => p.entrega && !['liberada', 'cancelada'].includes(p.entrega.estado));
  // Los que más esperan, primero
  const pedidos = (verEntregas ? conEntrega : paso ? todos.filter((p) => p.estado === paso.estado) : todos).sort((a, b) =>
    verEntregados ? (b.entregado_en ?? '').localeCompare(a.entregado_en ?? '') : a.estado_desde.localeCompare(b.estado_desde),
  );
  const cuenta = (estado: string) => todos.filter((p) => p.estado === estado).length;
  const firmados = await firmarEvidencias(supabase, pedidos);
  // Envíos del panel de la transportadora (0039); si la tabla no existe, queda vacío
  const { data: envios } = pedidos.length
    ? await supabase.from('envios').select('pedido_id, codigo, estado, retiro_programado_para').eq('tipo', 'ida').in('pedido_id', pedidos.map((p) => p.id))
    : { data: [] };
  // Chat del pedido (0042)
  const { data: msgs } = pedidos.length
    ? await supabase.from('pedido_mensajes').select('id, pedido_id, rol, texto, creado_en').in('pedido_id', pedidos.map((p) => p.id)).order('creado_en')
    : { data: [] };
  const msgsDe = (id: string) => ((msgs ?? []) as { id: number; pedido_id: string; rol: string; texto: string; creado_en: string }[]).filter((m) => m.pedido_id === id);
  const envioDe = new Map(((envios ?? []) as { pedido_id: string; codigo: string; estado: string; retiro_programado_para: string | null }[]).map((e) => [e.pedido_id, e]));

  return (
    <div className="contenedor pt-4 md:pt-8">
      <AutoRefresco segundos={60} />
      <h1 className="text-2xl font-extrabold text-violeta">Logística</h1>
      <p className="mt-1 text-sm text-carbon-500">
        Cada paso tiene {SEMAFORO_MIN.rojo} minutos como máximo. Semáforo: verde hasta {SEMAFORO_MIN.amarillo} min, amarillo hasta {SEMAFORO_MIN.rojo}, rojo pasados los {SEMAFORO_MIN.rojo}.
      </p>

      <nav className="sin-scroll -mx-4 mt-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:px-0">
        <Link href="/logistica" className={`chip shrink-0 ${!searchParams.paso ? 'chip-activo' : ''}`}>
          En curso{!verEntregados && ` (${todos.length})`}
        </Link>
        {PASOS_LOGISTICA.map((p, i) => (
          <Link key={p.estado} href={`/logistica?paso=${p.estado}`} className={`chip shrink-0 ${searchParams.paso === p.estado ? 'chip-activo' : ''}`}>
            {i + 1}. {p.corto}{!verEntregados && ` (${cuenta(p.estado)})`}
          </Link>
        ))}
        <Link href="/logistica?paso=entrega" className={`chip shrink-0 ${verEntregas ? 'chip-activo' : ''}`}>
          Entregas informadas{!verEntregados && ` (${conEntrega.length})`}
        </Link>
        <Link href="/logistica?paso=entregados" className={`chip shrink-0 ${verEntregados ? 'chip-activo' : ''}`}>
          Entregados
        </Link>
      </nav>

      <div className="mt-5 space-y-4">
        {error && <p className="text-sm text-error">{error.message}</p>}
        {!pedidos.length && (
          <Vacio
            icono={Inbox}
            titulo={verEntregados ? 'Todavía no hay entregas' : 'No hay pedidos para coordinar'}
            texto={verEntregados ? undefined : 'Cuando el admin aprueba un pago, el pedido aparece acá.'}
          />
        )}
        {pedidos.map((p) => (
          <TarjetaLogistica key={p.id} pedido={p} firmados={firmados} sitio={sitioPublico()} envioTr={envioDe.get(p.id) ?? null} mensajes={msgsDe(p.id)} />
        ))}
      </div>
    </div>
  );
}
