import Link from 'next/link';
import { redirect } from 'next/navigation';
import { requerirSesion } from '@/lib/sesion';
import { requerirContrato } from '@/lib/contrato';
import { planDelVendedor } from '@/lib/planes';
import { fecha } from '@/lib/format';
import { diaMesPromo } from '@/lib/catalogo';
import { estadoSuspension } from '@/lib/faltas';
import { Aviso } from '@/components/ui/Aviso';
import { Titulo } from '@/components/ui/Titulo';
import { FormPrenda } from './FormPrenda';
import { GuiaPublicar } from './GuiaPublicar';
import { PedirUbicacion } from '../PedirUbicacion';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Publicar prenda' };

export default async function Publicar({ searchParams }: { searchParams: { bienvenida?: string; ubicacion?: string } }) {
  const { supabase, user } = await requerirSesion('/vender/publicar');
  await requerirContrato(supabase, '/vender/publicar');
  const { data: vendedor } = await supabase.from('vendedores').select('*').eq('perfil_id', user.id).maybeSingle();
  if (!vendedor) redirect('/vender');
  const [{ plan, comision }, { count: publicados }, { count: historicas }, { data: retiro }] = await Promise.all([
    planDelVendedor(supabase, vendedor),
    supabase.from('prendas').select('id', { count: 'exact', head: true }).eq('vendedor_id', user.id).in('estado', ['activa', 'pausada', 'reservada']),
    supabase.from('prendas').select('id', { count: 'exact', head: true }).eq('vendedor_id', user.id),
    supabase.from('vendedores_privado').select('lat_retiro').eq('perfil_id', user.id).maybeSingle(),
  ]);
  // Vendedores anteriores al pin de retiro (0039): se les pide marcarlo (no bloquea publicar)
  const faltaPin = !!retiro && retiro.lat_retiro == null;
  const susp = estadoSuspension(vendedor);
  const lleno = plan.max_productos !== null && (publicados ?? 0) >= plan.max_productos;

  return (
    <div className="contenedor max-w-2xl pt-4 md:pt-8">
      <Titulo titulo="Publicar prenda" subtitulo="En menos de dos minutos" volver="/vender" />
      {faltaPin && !searchParams.bienvenida && <PedirUbicacion volver="/vender/publicar" />}
      {searchParams.ubicacion && !faltaPin && (
        <div className="mb-4">
          <Aviso tipo="ok">¡Gracias! Guardamos tu ubicación de retiro.</Aviso>
        </div>
      )}
      {searchParams.bienvenida && (
        <div className="mb-4">
          <Aviso tipo="ok">¡Listo, ya sos vendedor! Publicá tu primera prenda.</Aviso>
        </div>
      )}
      {/* Manual de cómo publicar: abierto en las primeras publicaciones, después queda plegado */}
      <GuiaPublicar abierta={!!searchParams.bienvenida || (historicas ?? 0) < 3} diasPublicacion={plan.dias_publicacion} venceDias={plan.vence_publicacion} />
      {susp.suspendido ? (
        <Aviso tipo="error">
          {susp.definitiva
            ? 'Tu cuenta de vendedor está suspendida de forma definitiva por acumular 3 faltas. No podés publicar.'
            : `Tu cuenta de vendedor está suspendida hasta el ${fecha(susp.hasta)} por publicar prendas que ya no tenías. Hasta entonces no podés publicar.`}{' '}
          Si creés que es un error, escribinos.
        </Aviso>
      ) : lleno ? (
        <Aviso tipo="alerta">
          Tu plan {plan.nombre} permite hasta {plan.max_productos} productos publicados
          {plan.promo_vigente && ` (promo hasta el ${diaMesPromo(plan.promo_hasta)})`} y ya llegaste. Retirá alguno o{' '}
          <Link href="/vender/suscripcion" className="font-bold underline">pasate a un plan más alto</Link>.
        </Aviso>
      ) : (
        <FormPrenda usuarioId={user.id} comisionPct={comision} inventario={plan.inventario} nombrePlan={plan.nombre} />
      )}
    </div>
  );
}
