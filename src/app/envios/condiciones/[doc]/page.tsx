import { notFound } from 'next/navigation';
import { ENVIOS_CONDICIONES, type DocumentoEnvios } from '@/legal/envios';
import { TextoLegal } from '@/components/TextoLegal';
import { Titulo } from '@/components/ui/Titulo';

export default function CondicionesEnvios({ params }: { params: { doc: string } }) {
  const c = ENVIOS_CONDICIONES[params.doc as DocumentoEnvios];
  if (!c) notFound();
  return (
    <>
      <Titulo titulo={c.titulo} subtitulo={`Versión ${c.version} (borrador)`} volver={`/envios/${params.doc}`} />
      <div className="tarjeta p-5">
        <TextoLegal texto={c.texto} />
      </div>
    </>
  );
}
