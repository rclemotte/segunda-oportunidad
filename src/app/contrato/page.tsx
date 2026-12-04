import Link from 'next/link';
import { CheckCircle2, Download } from 'lucide-react';
import { obtenerSesion } from '@/lib/sesion';
import { contratoAceptado, fechaHoraPy, misAceptaciones } from '@/lib/contrato';
import { CONTRATO_TEXTO, CONTRATO_VERSION } from '@/legal/contrato';
import { TextoLegal } from '@/components/TextoLegal';
import { FormAceptar } from './FormAceptar';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Contrato de adhesión y términos' };

export default async function Contrato({ searchParams }: { searchParams: { volver?: string } }) {
  const { supabase, user } = await obtenerSesion();
  const volver = searchParams.volver?.startsWith('/') && !searchParams.volver.startsWith('//') ? searchParams.volver : '/cuenta/contrato';
  const aceptado = user ? await contratoAceptado(supabase) : false;
  const ultima = user && aceptado ? (await misAceptaciones(supabase, user.id)).find((a) => a.version === CONTRATO_VERSION) : undefined;

  const panel = !user ? (
    <div className="tarjeta space-y-3 p-5 text-sm">
      <p>Para comprar, vender o publicar tenés que tener una cuenta y aceptar este contrato.</p>
      <div className="flex flex-wrap gap-2">
        <Link href={`/ingresar?next=${encodeURIComponent('/contrato?volver=' + volver)}`} className="btn-primario h-10 px-4">Ingresar</Link>
        <Link href={`/registro?next=${encodeURIComponent('/contrato?volver=' + volver)}`} className="btn-secundario h-10 px-4">Crear cuenta</Link>
      </div>
    </div>
  ) : aceptado ? (
    <div className="tarjeta flex flex-wrap items-center justify-between gap-3 p-5 text-sm">
      <p className="flex items-center gap-2 font-semibold text-ok">
        <CheckCircle2 className="h-5 w-5" /> Aceptaste la versión {CONTRATO_VERSION}
        {ultima ? ` el ${fechaHoraPy(ultima.aceptado_en)}` : ''}.
      </p>
      <Link href="/cuenta/contrato" className="btn-secundario h-10 px-4">
        <Download className="h-4 w-4" /> Ver y descargar
      </Link>
    </div>
  ) : (
    <div className="tarjeta space-y-2 border-2 border-violeta/30 p-5">
      <p className="font-extrabold text-violeta">Antes de operar, aceptá el contrato</p>
      <FormAceptar version={CONTRATO_VERSION} volver={volver} />
    </div>
  );

  return (
    <div className="contenedor max-w-3xl space-y-4 pt-4 md:pt-8">
      {user && !aceptado && panel}
      <article className="tarjeta p-6">
        <TextoLegal texto={CONTRATO_TEXTO} />
      </article>
      {panel}
    </div>
  );
}
