import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requerirAdmin } from '@/lib/sesion';
import { nombreEnvio } from '@/lib/catalogo';
import { ChatPedido, type Mensaje } from '@/components/pedidos/ChatPedido';
import { Infracciones, type Infraccion, type Parte } from '../../Infracciones';

export const dynamic = 'force-dynamic';

/** Admin → Mensajes → chat de un pedido: leer, escribir como Pasamanos y ver lo que tapó el filtro */
export default async function PedidoChatAdmin({ params }: { params: { id: string } }) {
  if (!/^[0-9a-f-]{36}$/i.test(params.id)) notFound();
  const { supabase } = await requerirAdmin();
  const { data: p } = await supabase
    .from('pedidos')
    .select('id, estado, metodo_envio, vendedor_id, compras(id, numero, comprador_id), vendedores(alias)')
    .eq('id', params.id)
    .maybeSingle();
  if (!p) notFound();
  const compra = p.compras as unknown as { id: string; numero: number; comprador_id: string };
  const alias = (p.vendedores as unknown as { alias: string } | null)?.alias ?? 'Vendedor';
  const ids = [compra.comprador_id, p.vendedor_id];
  const [{ data: msgs }, { data: infr }, { data: perfiles }, { data: bloqueos }, { data: abierto }] = await Promise.all([
    supabase.from('pedido_mensajes').select('*').eq('pedido_id', p.id).order('creado_en'),
    supabase.from('chat_infracciones').select('id, perfil_id, texto_original, tipos, creado_en').eq('origen', 'pedido').eq('ref_id', p.id).order('creado_en'),
    supabase.from('perfiles').select('id, nombre').in('id', ids),
    supabase.from('chat_bloqueos').select('perfil_id').in('perfil_id', ids).is('desbloqueado_en', null),
    supabase.rpc('chat_abierto', { p_pedido: p.id }),
  ]);
  const nombre = (id: string) => (perfiles ?? []).find((x) => x.id === id)?.nombre || 'Sin nombre';
  const bloq = new Set((bloqueos ?? []).map((b) => b.perfil_id));
  const partes: Parte[] = [
    { id: compra.comprador_id, nombre: nombre(compra.comprador_id), rol: 'comprador', bloqueado: bloq.has(compra.comprador_id) },
    { id: p.vendedor_id, nombre: `${nombre(p.vendedor_id)} · ${alias}`, rol: 'vendedor', bloqueado: bloq.has(p.vendedor_id) },
  ];

  return (
    <div className="space-y-4">
      <Link href="/admin/mensajes?tab=pedidos" className="text-sm font-bold text-violeta">← Mensajes</Link>
      <div className="tarjeta p-3 text-sm">
        <p className="font-bold text-tinta">Compra #{compra.numero} · {nombreEnvio(p.metodo_envio)}</p>
        <p className="text-carbon-500">Estado: {p.estado}. <Link href={`/logistica?paso=curso#p-${params.id}`} className="font-bold text-violeta underline">Ver en Logística</Link></p>
      </div>
      <Infracciones infracciones={(infr ?? []) as Infraccion[]} partes={partes} />
      <ChatPedido pedidoId={p.id} yo="pasamanos" inicial={(msgs ?? []) as Mensaje[]} abierto={!!abierto} metodo={p.metodo_envio} titulo="Chat comprador ↔ vendedor" />
    </div>
  );
}
