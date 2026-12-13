import Link from 'next/link';
import { Bike, Car, ClipboardList, MapPinned, PackageCheck, Route, ShieldCheck, Store, Wallet } from 'lucide-react';
import { obtenerSesion } from '@/lib/sesion';
import { Titulo } from '@/components/ui/Titulo';
import { AvisoPrueba } from '@/components/enviosPropios/AvisoPrueba';

export default async function EnviosInicio() {
  const { supabase, user } = await obtenerSesion();
  const [{ data: com }, { data: con }, { data: zonas }] = await Promise.all([
    user ? supabase.from('comercios_logisticos').select('id').eq('perfil_id', user.id).maybeSingle() : Promise.resolve({ data: null }),
    user ? supabase.from('conductores').select('id').eq('perfil_id', user.id).maybeSingle() : Promise.resolve({ data: null }),
    supabase.from('zonas_envio').select('departamento').eq('activo', true),
  ]);
  const zonasTxt = (zonas ?? []).map((z) => z.departamento).join(' y ') || 'Asunción y Central';

  const comercio = [
    { i: ClipboardList, t: 'Cargás tus envíos', d: 'Vendas por Instagram, WhatsApp, tu web o tu local. No hace falta publicar en Pasamanos.' },
    { i: Route, t: 'Los agrupamos', d: 'Juntamos paquetes de varios comercios con destinos cercanos en una misma ruta.' },
    { i: PackageCheck, t: 'Pagás solo el envío', d: 'Sin comisión sobre lo que vendés. El precio se confirma antes de pagar.' },
  ];
  const conductor = [
    { i: Bike, t: 'Con tu moto o tu auto', d: 'Usás tu propio vehículo. Sin horario fijo.' },
    { i: MapPinned, t: 'Elegís tus rutas', d: 'Antes de aceptar ves la zona, los paquetes, la distancia y cuánto cobrás.' },
    { i: Wallet, t: 'Cobrás cada semana', d: 'Por transferencia a tu cuenta, por las rutas que hiciste.' },
  ];

  return (
    <>
      <Titulo titulo="Pasamanos Envíos" subtitulo={`Envíos compartidos entre comercios, con conductores verificados · ${zonasTxt}`} />
      <div className="mb-5"><AvisoPrueba /></div>
      <div className="grid gap-4 md:grid-cols-2">
        <section className="tarjeta space-y-4 p-5">
          <h2 className="flex items-center gap-2 text-lg font-extrabold text-violeta"><Store className="h-5 w-5" /> Para comercios</h2>
          <ul className="space-y-3 text-sm">
            {comercio.map(({ i: I, t, d }) => (
              <li key={t} className="flex gap-3"><I className="mt-0.5 h-5 w-5 shrink-0 text-violeta" /><span><b className="text-violeta">{t}.</b> {d}</span></li>
            ))}
          </ul>
          <Link href="/envios/comercio" className="btn-lima h-12 w-full">{com ? 'Ir a mi comercio' : 'Registrar mi comercio'}</Link>
        </section>
        <section className="tarjeta space-y-4 p-5">
          <h2 className="flex items-center gap-2 text-lg font-extrabold text-violeta"><Car className="h-5 w-5" /> Para conductores</h2>
          <ul className="space-y-3 text-sm">
            {conductor.map(({ i: I, t, d }) => (
              <li key={t} className="flex gap-3"><I className="mt-0.5 h-5 w-5 shrink-0 text-violeta" /><span><b className="text-violeta">{t}.</b> {d}</span></li>
            ))}
          </ul>
          <Link href="/envios/conductor" className="btn-primario h-12 w-full">{con ? 'Ir a mi panel de conductor' : 'Quiero ser conductor'}</Link>
        </section>
      </div>
      <p className="mt-5 flex items-start gap-2 text-[13px] text-carbon-500">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-violeta" />
        Cada conductor se verifica antes de su primera ruta. Por ahora solo transportamos ropa, calzado, accesorios y otros productos de bajo riesgo.
      </p>
    </>
  );
}
