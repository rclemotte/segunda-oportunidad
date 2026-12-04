import Link from 'next/link';
import { Download, FileText } from 'lucide-react';
import { requerirSesion } from '@/lib/sesion';
import { fechaHoraPy, hashContrato, misAceptaciones } from '@/lib/contrato';
import { CONTRATO_VERSION } from '@/legal/contrato';
import { Titulo } from '@/components/ui/Titulo';
import { Vacio } from '@/components/ui/Vacio';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Mi contrato' };

export default async function MiContrato() {
  const { supabase, user } = await requerirSesion('/cuenta/contrato');
  const aceptaciones = await misAceptaciones(supabase, user.id);
  const vigente = aceptaciones.find((a) => a.version === CONTRATO_VERSION);

  return (
    <div className="contenedor max-w-3xl pt-4 md:pt-8">
      <Titulo titulo="Contrato de adhesión" subtitulo={`Versión vigente ${CONTRATO_VERSION}`} volver="/cuenta" />
      {!vigente && (
        <Vacio
          icono={FileText}
          titulo="Todavía no aceptaste la versión vigente"
          texto="Lo necesitás para comprar, vender, publicar y contratar planes."
          accion={{ href: '/contrato?volver=/cuenta/contrato', label: 'Leer y aceptar' }}
        />
      )}
      {aceptaciones.length > 0 && (
        <section className="tarjeta space-y-3 p-5 text-sm">
          <div className="flex flex-wrap gap-2">
            <Link href="/contrato" className="btn-secundario h-10 px-4">
              <FileText className="h-4 w-4" /> Leer el contrato
            </Link>
            <a href="/cuenta/contrato/descargar" className="btn-primario h-10 px-4">
              <Download className="h-4 w-4" /> Descargar con mi registro
            </a>
          </div>
          <p className="text-[12px] text-carbon-500">El archivo descargado se abre en cualquier navegador; desde ahí lo podés imprimir o guardar como PDF.</p>
          <ul className="divide-y divide-carbon/5">
            {aceptaciones.map((a) => (
              <li key={a.id} className="py-3">
                <p className="font-bold text-violeta">
                  {a.tipo === 'aceptacion' ? 'Aceptación' : 'Confirmación'} · versión {a.version}
                </p>
                <dl className="mt-1 grid gap-x-4 gap-y-0.5 text-[13px] sm:grid-cols-[auto_1fr]">
                  <dt className="text-carbon-500">Fecha y hora</dt>
                  <dd>{fechaHoraPy(a.aceptado_en)}</dd>
                  <dt className="text-carbon-500">Cuenta</dt>
                  <dd>{user.email}</dd>
                  <dt className="text-carbon-500">IP</dt>
                  <dd>{a.ip || '—'}</dd>
                  <dt className="text-carbon-500">Sesión</dt>
                  <dd className="break-all">{a.sesion_id || '—'}</dd>
                  <dt className="text-carbon-500">Huella del texto</dt>
                  <dd className="break-all font-mono text-[11px]">
                    {a.hash_texto}
                    {a.version === CONTRATO_VERSION && a.hash_texto !== hashContrato() && ' (el texto se actualizó después)'}
                  </dd>
                </dl>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
