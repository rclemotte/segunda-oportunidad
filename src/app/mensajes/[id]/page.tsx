import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requerirSesion } from '@/lib/sesion';
import { urlFoto } from '@/lib/storage';
import { gs } from '@/lib/format';
import { ESTADO_CONSULTA, type DetalleConsulta, type MensajeConsulta } from '@/lib/chat';
import { Titulo } from '@/components/ui/Titulo';
import { ChatConsulta } from '@/components/chat/ChatConsulta';
import { ActivarNotificaciones } from '@/components/chat/ActivarNotificaciones';
import { textoTalle } from '@/lib/catalogo';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Consulta' };

/** Una consulta antes de comprar (0086): la prenda arriba con Comprar / Hacer oferta y el chat abajo. */
export default async function Consulta({ params }: { params: { id: string } }) {
  if (!/^[0-9a-f-]{36}$/i.test(params.id)) notFound();
  const { supabase, user } = await requerirSesion(`/mensajes/${params.id}`);
  const { data: det } = await supabase.rpc('consulta_detalle', { p_consulta: params.id });
  const d = det as DetalleConsulta | null;
  if (!d) notFound();

  const [{ data: msgs }, { data: estado }] = await Promise.all([
    supabase.from('consulta_mensajes').select('id, autor, rol, texto, fotos, tapado, creado_en').eq('consulta_id', d.id).order('creado_en'),
    supabase.rpc('chat_mi_estado'),
  ]);
  const mensajes = (msgs ?? []) as MensajeConsulta[];
  const rutas = mensajes.flatMap((m) => m.fotos);
  const { data: firmadas } = rutas.length ? await supabase.storage.from('chat').createSignedUrls(rutas, 3600) : { data: [] };
  const fotos = Object.fromEntries((firmadas ?? []).filter((f) => f.path).map((f) => [f.path!, f.signedUrl]));
  const abierta = d.estado === 'abierta';
  const otro = d.rol === 'comprador' ? d.vendedor : d.comprador;

  return (
    <div className="contenedor max-w-2xl pt-4 md:pt-8">
      <Titulo titulo={otro} subtitulo={d.rol === 'comprador' ? 'Consulta al vendedor' : d.rol === 'vendedor' ? 'Te consulta por tu prenda' : `Consulta de ${d.comprador} a ${d.vendedor}`} volver="/mensajes" />

      <div className="tarjeta mb-3 flex items-center gap-3 p-3">
        <Link href={`/prenda/${d.prenda_id}`} className="h-16 w-16 shrink-0 overflow-hidden rounded-xl bg-lavanda">
          {d.foto && <img src={urlFoto(d.foto)} alt={d.titulo} className="h-full w-full object-cover" />}
        </Link>
        <Link href={`/prenda/${d.prenda_id}`} className="min-w-0 flex-1">
          <span className="block truncate font-bold text-tinta">{d.titulo}</span>
          <span className="block text-[13px] text-carbon-500">{textoTalle(d.talle)}</span>
          <span className="block font-extrabold text-violeta">{gs(d.precio_gs)}</span>
        </Link>
        {d.rol === 'comprador' && abierta && d.prenda_estado === 'activa' && (
          <div className="flex shrink-0 flex-col gap-1.5">
            <Link href={`/prenda/${d.prenda_id}#comprar`} className="btn-primario h-9 px-4 text-[13px]">Comprar</Link>
            <Link href={`/prenda/${d.prenda_id}#oferta`} className="btn-secundario h-9 px-4 text-[13px]">Hacer oferta</Link>
          </div>
        )}
      </div>

      {!abierta && <p className="mb-3 rounded-2xl bg-lavanda px-4 py-3 text-[13px] text-violeta">{ESTADO_CONSULTA[d.estado]}</p>}
      {abierta && d.prenda_estado === 'reservada' && (
        <p className="mb-3 rounded-2xl bg-alerta-bg px-4 py-3 text-[13px] text-alerta">Esta prenda está reservada por otra compra en curso.</p>
      )}

      <ActivarNotificaciones compacto />
      <ChatConsulta
        consultaId={d.id}
        uid={user.id}
        yo={d.rol}
        inicial={mensajes}
        fotosIniciales={fotos}
        abierta={abierta}
        bloqueado={d.rol !== 'pasamanos' && (estado as { bloqueado?: boolean } | null)?.bloqueado === true}
        nombres={{ comprador: d.comprador, vendedor: d.vendedor }}
      />
    </div>
  );
}
