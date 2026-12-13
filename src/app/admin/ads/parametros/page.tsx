import { requerirAdmin } from '@/lib/sesion';
import { FormParametros } from './FormParametros';

export const dynamic = 'force-dynamic';

export default async function ParametrosAds() {
  const { supabase } = await requerirAdmin();
  const { data } = await supabase.from('ajustes').select('clave, valor').like('clave', 'ads_%');
  const ajustes = Object.fromEntries((data ?? []).map((x) => [x.clave as string, Number(x.valor)]));
  return <FormParametros ajustes={ajustes} />;
}
