import { requerirAdmin } from '@/lib/sesion';
import { DEPARTAMENTOS } from '@/lib/catalogo';
import type { Nivel, TipoVehiculo } from '@/lib/enviosPropios';
import { Aviso } from '@/components/ui/Aviso';
import { FormParametros } from './FormParametros';
import { FormTarifas } from './FormTarifas';
import { FormBloques } from './FormBloques';
import type { BloquePe, CategoriaPe, TramoPe } from '@/lib/enviosPropios';

export const dynamic = 'force-dynamic';

export default async function ParametrosEnvios() {
  const { supabase } = await requerirAdmin();
  const [{ data: aj }, { data: nv, error }, { data: tp }, { data: zs }] = await Promise.all([
    supabase.from('ajustes').select('clave, valor').in('clave', ['pe_modo_prueba', 'pe_tope_paquete_gs', 'pe_tope_ruta_gs', 'pe_aviso_vencimiento_dias', 'pe_precio_combustible_gs', 'pe_radio_km', 'pe_contribucion_obj_gs', 'pe_peso_max_kg', 'pe_volumen_max_l', 'pe_cotizacion_horas', 'pe_pago_horas', 'pe_factor_estimado', 'pe_max_entregas_ruta', 'pe_velocidad_kmh', 'pe_minutos_parada', 'pe_liberar_horas', 'pe_intentos_codigo', 'pe_reserva_paquete_gs']),
    supabase.from('niveles_conductor').select('*').order('orden'),
    supabase.from('tipos_vehiculo').select('*').order('orden'),
    supabase.from('zonas_envio').select('*'),
  ]);
  const [{ data: tr }, { data: ct }, { data: bl }] = await Promise.all([
    supabase.from('tarifas_pe').select('*').order('hasta_km'),
    supabase.from('categorias_pe').select('*').order('orden'),
    supabase.from('bloques_pe').select('*').order('orden'),
  ]);
  if (error) return <Aviso tipo="error">Falta correr la migración 0058 en Supabase ({error.message}).</Aviso>;
  const ajustes = Object.fromEntries((aj ?? []).map((x) => [x.clave as string, Number(x.valor)]));
  return (
    <div className="space-y-5">
    {bl && <FormBloques bloques={bl as BloquePe[]} />}
    {tr && <FormTarifas tramos={(tr ?? []) as TramoPe[]} categorias={(ct ?? []) as CategoriaPe[]} />}
    <FormParametros
      ajustes={ajustes}
      niveles={(nv ?? []) as Nivel[]}
      tipos={(tp ?? []) as TipoVehiculo[]}
      zonas={(zs ?? []) as { departamento: string; activo: boolean }[]}
      departamentos={[...DEPARTAMENTOS]}
    />
    </div>
  );
}
