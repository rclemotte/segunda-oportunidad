import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requerirAdmin } from '@/lib/sesion';
import { urlFoto } from '@/lib/storage';
import { gs } from '@/lib/format';
import { ESTADO_CONSULTA, type DetalleConsulta, type MensajeConsulta } from '@/lib/chat';
import { ChatConsulta } from '@/components/chat/ChatConsulta';
import { Infracciones, type Infraccion, type Parte } from '../../Infracciones';

export const dynamic = 'force-dynamic';

/** Admin → Mensajes → una consulta: leer, escribir como Pasamanos y ver lo que tapó el filtro */
export default async function ConsultaAdmin({ params }: { params: { id: string } }) {
  if (!/^[0-9a-f-]{36}$/i.test(params.id)) notFound();
  const { supabase, user } = await requerirAdmin();
  const [{ data: det }, { data: c }] = await Promise.all([
    supabase.rpc('consulta_detalle', { p_consulta: params.id }),
    supabase.from('consultas').select('comprador_id, vendedor_id').eq('id', params.id).maybeSingle(),
  ]);
  const d = det as DetalleConsulta | null;
  if (!d || !c) notFound();
  const ids = [c.comprador_id, c.vendedor_id];
  const [{ data: msgs }, { data: infr }, { data: perfiles }, { data: bloqueos }] = await Promise.all([
    supabase.from('consulta_mensajes').select('id, autor, rol, texto, fotos, tapado, creado_en').eq('consulta_id', d.id).order('creado_en'),
    supabase.from('chat_infracciones').select('id, perfil_id, texto_original, tipos, creado_en').eq('origen', 'consulta').eq('ref_id', d.id).order('creado_en'),
    supabase.from('perfiles').select('id, nombre').in('id', ids),
    supabase.from('chat_bloqueos').select('perfil_id').in('perfil_id', ids).is('desbloqueado_en', null),
  ]);
  const mensajes = (msgs ?? []) as MensajeConsulta[];
  const rutas = mensajes.flatMap((m) => m.fotos);
  const { data: firmadas } = rutas.length ? await supabase.storage.from('chat').createSignedUrls(rutas, 3600) : { data: [] };
  const fotos = Object.fromEntries((firmadas ?? []).filter((f) => f.path).map((f) => [f.path!, f.signedUrl]));
  const nombre = (id: string) => (perfiles ?? []).find((p) => p.id === id)?.nombre || 'Sin nombre';
  const bloq = new Set((bloqueos ?? []).map((b) => b.perfil_id));
  const partes: Parte[] = [
    { id: c.comprador_id, nombre: nombre(c.comprador_id), rol: 'comprador', bloqueado: bloq.has(c.comprador_id) },
    { id: c.vendedor_id, nombre: `${nombre(c.vendedor_id)} · ${d.vendedor}`, rol: 'vendedor', bloqueado: bloq.has(c.vendedor_id) },
  ];

  return (
    <div className="space-y-4">
      <Link href="/admin/mensajes" className="text-sm font-bold text-violeta">← Mensajes</Link>
      <div className="tarjeta flex items-center gap-3 p-3">
        <Link href={`/prenda/${d.prenda_id}`} className="h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-lavanda">
          {d.foto && <img src={urlFoto(d.foto)} alt="" className="h-full w-full object-cover" />}
        </Link>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-bold text-tinta">{d.titulo}</span>
          <span className="block text-[13px] text-carbon-500">{gs(d.precio_gs)} · consulta de {d.comprador} a {d.vendedor}</span>
          {d.estado !== 'abierta' && <span className="block text-[12px] text-carbon-500">{ESTADO_CONSULTA[d.estado]}</span>}
        </span>
      </div>
      <Infracciones infracciones={(infr ?? []) as Infraccion[]} partes={partes} />
      <ChatConsulta
        consultaId={d.id}
        uid={user.id}
        yo="pasamanos"
        inicial={mensajes}
        fotosIniciales={fotos}
        abierta={d.estado === 'abierta'}
        bloqueado={false}
        nombres={{ comprador: d.comprador, vendedor: d.vendedor }}
      />
    </div>
  );
}
