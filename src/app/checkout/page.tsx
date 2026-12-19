import { requerirSesion } from '@/lib/sesion';
import { requerirContrato } from '@/lib/contrato';
import { FormCheckout } from './FormCheckout';
import { MarcarEmbudo } from '@/components/MarcarEmbudo';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Entrega y pago' };

export default async function Checkout() {
  const { supabase, user, perfil } = await requerirSesion('/checkout');
  await requerirContrato(supabase, '/checkout');
  const { data: tarifas } = await supabase.from('tarifas_envio').select('*').eq('activo', true).order('orden');
  const { data: sucursales } = await supabase
    .from('sucursales_envio')
    .select('id, nombre, ciudad, departamento, region, direccion, telefono')
    .eq('activo', true)
    .order('orden');

  const cuenta = {
    banco: process.env.TRANSFERENCIA_BANCO ?? '',
    titular: process.env.TRANSFERENCIA_TITULAR ?? '',
    numero: process.env.TRANSFERENCIA_CUENTA ?? '',
    documento: process.env.TRANSFERENCIA_DOCUMENTO ?? '',
    alias: process.env.TRANSFERENCIA_ALIAS ?? '',
  };

  return (
    <div className="contenedor max-w-3xl pt-4 md:pt-8">
      <MarcarEmbudo paso="formulario" />
      <FormCheckout
        usuarioId={user.id}
        tarifas={tarifas ?? []}
        sucursales={sucursales ?? []}
        cuenta={cuenta}
        nombreInicial={perfil?.nombre ?? ''}
        telefonoInicial={perfil?.telefono ?? ''}
        departamentoInicial={perfil?.departamento || 'Central'}
        ciudadInicial={perfil?.ciudad ?? ''}
      />
    </div>
  );
}
