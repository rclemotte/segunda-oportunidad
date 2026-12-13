import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Info, ShieldCheck } from 'lucide-react';
import { crearClienteServidor } from '@/lib/supabase/server';
import { nombreTipo } from '@/lib/ads';
import { Titulo } from '@/components/ui/Titulo';
import { Patrocinado } from '@/components/ads/Patrocinado';
import { FormDenuncia } from './FormDenuncia';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Sobre este anuncio', robots: { index: false } };

type Info = {
  pieza_id: string;
  anunciante: string;
  tipo: string;
  espacio: string;
  activa: boolean;
  titulo: string;
  por_categoria: boolean;
  por_busqueda: boolean;
  por_departamento: boolean;
  por_horario: boolean;
  autorizado: string | null;
};

/** "Sobre este anuncio": quién lo paga, por qué aparece y cómo denunciarlo (Pasamanos Ads, 0067). */
export default async function SobreAnuncio({ params }: { params: { id: string } }) {
  if (!/^[0-9a-f-]{36}$/i.test(params.id) || !process.env.NEXT_PUBLIC_SUPABASE_URL) notFound();
  const { data } = await crearClienteServidor().rpc('ads_info_pieza', { p_pieza: params.id });
  const info = data as Info | null;
  if (!info) notFound();
  const motivos = [
    info.por_categoria && 'la categoría que estabas mirando',
    info.por_busqueda && 'lo que buscaste',
    info.por_departamento && 'tu departamento, si lo cargaste en tu perfil',
    info.por_horario && 'la hora del día',
  ].filter(Boolean) as string[];

  return (
    <div className="contenedor max-w-2xl space-y-5 pt-4 md:pt-8">
      <Titulo titulo="Sobre este anuncio" subtitulo={info.titulo || info.espacio} volver="/" />
      <section className="tarjeta space-y-3 p-5 text-sm">
        <div className="flex items-center gap-2">
          <Patrocinado />
          <span className="text-carbon-500">{info.espacio}</span>
        </div>
        <p>
          Lo paga <b className="text-violeta">{info.anunciante}</b> ({nombreTipo(info.tipo as never)}).
          {info.autorizado && <> Autorización: {info.autorizado}.</>}
        </p>
        <p className="flex gap-2">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-violeta" />
          <span>
            Lo ves por {motivos.length ? motivos.join(', ') : 'el lugar de Pasamanos donde estabas'}. No usamos tu historial, tus compras ni
            tus datos personales para elegir anuncios, y no compartimos nada tuyo con los anunciantes.
          </span>
        </p>
        <p className="flex gap-2 text-carbon-500">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-violeta" />
          <span>Todos los anuncios pasan por nuestras reglas: nada engañoso, ilegal, falsificado ni financiero sin autorización.</span>
        </p>
      </section>
      <section className="tarjeta space-y-3 p-5">
        <h2 className="text-lg font-extrabold text-tinta">¿Algo está mal con este anuncio?</h2>
        <FormDenuncia pieza={info.pieza_id} />
      </section>
      <p className="text-center text-[13px] text-carbon-500">
        ¿Querés anunciar? <Link href="/anunciar" className="font-bold text-violeta underline">Pasamanos Ads</Link>
      </p>
    </div>
  );
}
