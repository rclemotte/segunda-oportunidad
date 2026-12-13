import Link from 'next/link';
import { requerirSesion } from '@/lib/sesion';
import { ESTADOS_ALTA, docActual, type Comercio, type DocLogistica, type DocRequerido, type Sucursal } from '@/lib/enviosPropios';
import { Aviso } from '@/components/ui/Aviso';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { Titulo } from '@/components/ui/Titulo';
import { AvisoPrueba } from '@/components/enviosPropios/AvisoPrueba';
import { SubirDocumento } from '@/components/enviosPropios/SubirDocumento';
import { FormComercio } from './FormComercio';
import { Sucursales } from './Sucursales';

export const metadata = { title: 'Mi comercio · Pasamanos Envíos' };

export default async function MiComercio() {
  const { supabase, user } = await requerirSesion('/envios/comercio');
  const [{ data: c }, { data: zs }] = await Promise.all([
    supabase.from('comercios_logisticos').select('*').eq('perfil_id', user.id).maybeSingle(),
    supabase.from('zonas_envio').select('departamento').eq('activo', true).order('departamento'),
  ]);
  const comercio = c as Comercio | null;
  const zonas = (zs ?? []).map((z) => z.departamento as string);

  let sucursales: Sucursal[] = [];
  let docs: DocLogistica[] = [];
  let reqs: DocRequerido[] = [];
  if (comercio) {
    const [s, d, r] = await Promise.all([
      supabase.from('comercio_sucursales').select('*').eq('comercio_id', comercio.id).order('creado_en'),
      supabase.from('docs_logistica').select('*').eq('comercio_id', comercio.id),
      supabase.from('docs_requeridos').select('*').eq('dueno', 'comercio').order('orden'),
    ]);
    sucursales = (s.data ?? []) as Sucursal[];
    docs = (d.data ?? []) as DocLogistica[];
    reqs = (r.data ?? []) as DocRequerido[];
  }

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <Titulo titulo={comercio ? comercio.nombre : 'Registrá tu comercio'} subtitulo="Pasamanos Envíos · solo logística, sin comisión sobre tus ventas" volver="/envios" />
        {comercio && <Etiqueta tono={ESTADOS_ALTA[comercio.estado].tono}>{ESTADOS_ALTA[comercio.estado].nombre}</Etiqueta>}
      </div>
      <div className="mb-4 space-y-3">
        <AvisoPrueba />
        {comercio?.estado === 'pendiente' && <Aviso tipo="info">Recibimos tu solicitud. Te avisamos cuando la revisemos. Mientras tanto podés corregir tus datos.</Aviso>}
        {comercio?.estado === 'rechazado' && <Aviso tipo="error">Necesitamos que corrijas tu solicitud: {comercio.motivo}</Aviso>}
        {comercio?.estado === 'aprobado' && (
          <div className="tarjeta flex flex-wrap items-center justify-between gap-3 p-4">
            <p className="text-sm"><b className="text-violeta">Tu comercio está aprobado.</b> Ya podés cargar envíos (de prueba hasta que arranquemos).</p>
            <div className="flex flex-wrap gap-2">
              <Link href="/envios/comercio/pagos" className="btn-secundario h-11 px-4 text-sm">Pagos</Link>
              <Link href="/envios/comercio/envios" className="btn-secundario h-11 px-4 text-sm">Mis envíos</Link>
              <Link href="/envios/comercio/envios/nuevo" className="btn-acento h-11 px-4 text-sm">Nuevo envío</Link>
            </div>
          </div>
        )}
      </div>
      {comercio?.estado === 'suspendido' ? (
        <Aviso tipo="error">Tu comercio está suspendido{comercio.motivo ? `: ${comercio.motivo}` : ''}. Escribinos para resolverlo.</Aviso>
      ) : (
        <div className="space-y-4">
          {comercio ? (
            <details className="tarjeta p-5" open={comercio.estado !== 'aprobado'}>
              <summary className="cursor-pointer text-lg font-extrabold text-violeta">Datos del comercio</summary>
              <div className="mt-3"><FormComercio inicial={comercio} zonas={zonas} /></div>
            </details>
          ) : (
            <FormComercio inicial={null} zonas={zonas} />
          )}
          {comercio && (
            <>
              <Sucursales sucursales={sucursales} zonas={zonas} />
              {reqs.length > 0 && (
                <section className="tarjeta space-y-3 p-5">
                  <h2 className="text-lg font-extrabold text-tinta">Documentos</h2>
                  {reqs.map((r) => (
                    <SubirDocumento key={r.tipo} req={r} actual={docActual(docs, r.tipo)} usuarioId={user.id} duenoId={comercio.id} />
                  ))}
                </section>
              )}
            </>
          )}
        </div>
      )}
    </>
  );
}
