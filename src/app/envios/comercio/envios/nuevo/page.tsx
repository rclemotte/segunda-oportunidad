import { redirect } from 'next/navigation';
import { hora, type BloquePe, type CategoriaPe, type Sucursal, type TramoPe } from '@/lib/enviosPropios';
import { Aviso } from '@/components/ui/Aviso';
import { Titulo } from '@/components/ui/Titulo';
import { AvisoPrueba } from '@/components/enviosPropios/AvisoPrueba';
import { ajustesPe, miComercio } from '../datos';
import { FormEnvio } from './FormEnvio';

export const metadata = { title: 'Nuevo envío · Pasamanos Envíos' };

export default async function NuevoEnvio() {
  const { supabase, user, comercio } = await miComercio('/envios/comercio/envios/nuevo');
  if (!comercio || comercio.estado !== 'aprobado') redirect('/envios/comercio');
  const [{ data: ss }, { data: cs }, { data: ts }, a, { data: bl }] = await Promise.all([
    supabase.from('comercio_sucursales').select('*').eq('comercio_id', comercio.id).eq('activo', true),
    supabase.from('categorias_pe').select('*').eq('habilitada', true).order('orden'),
    supabase.from('tarifas_pe').select('*').order('hasta_km'),
    ajustesPe(supabase),
    supabase.from('bloques_pe').select('*').eq('activo', true).order('orden'),
  ]);
  const bloques = (bl ?? []) as BloquePe[];
  return (
    <>
      <Titulo titulo="Nuevo envío" subtitulo={comercio.nombre} volver="/envios/comercio/envios" />
      {a.prueba && <div className="mb-4"><AvisoPrueba /></div>}
      {bloques.length > 0 && (
        <div className="mb-4">
          <Aviso tipo="info">
            Retiramos por bloques: {bloques.map((b) => `${b.nombre.toLowerCase()} de ${hora(b.retiro_desde)} a ${hora(b.retiro_hasta)} (pagá antes de las ${hora(b.corte)}${b.corte_dia_anterior ? ' del día anterior' : ''})`).join('; ')}.
          </Aviso>
        </div>
      )}
      <FormEnvio
        usuarioId={user.id}
        sucursales={(ss ?? []) as Sucursal[]}
        categorias={(cs ?? []) as CategoriaPe[]}
        tramos={(ts ?? []) as TramoPe[]}
        topeGs={a.tope}
        pesoMax={a.pesoMax}
        volMax={a.volMax}
        direccionPrincipal={`${comercio.direccion}, ${comercio.ciudad}`}
      />
    </>
  );
}
