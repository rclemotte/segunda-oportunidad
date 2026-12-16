import { requerirAdmin } from '@/lib/sesion';
import { FormParametros } from './FormParametros';
import { FormPortada } from './FormPortada';

export const dynamic = 'force-dynamic';

export default async function ParametrosAds() {
  const { supabase } = await requerirAdmin();
  const [{ data }, { data: portada }] = await Promise.all([
    supabase.from('ajustes').select('clave, valor').like('clave', 'ads_%'),
    supabase.from('ajustes').select('valor').eq('clave', 'portada_segundos').maybeSingle(),
  ]);
  const ajustes = Object.fromEntries((data ?? []).map((x) => [x.clave as string, Number(x.valor)]));
  return (
    <div className="space-y-4">
      <FormParametros ajustes={ajustes} />
      <FormPortada segundos={portada ? Number(portada.valor) : 5} />
    </div>
  );
}
