import { requerirAdmin } from '@/lib/sesion';
import { Aviso } from '@/components/ui/Aviso';
import { ListaCarritos, type CarritoAbandonado } from './ListaCarritos';

export const dynamic = 'force-dynamic';

/** Admin → Carritos (0036, opción A): carritos abandonados de quienes aceptaron avisos por WhatsApp */
export default async function CarritosAdmin() {
  const { supabase } = await requerirAdmin();
  const [{ data, error }, { data: ajustes }] = await Promise.all([
    supabase.rpc('admin_carritos_abandonados'),
    supabase.from('ajustes').select('clave, valor').in('clave', ['pm_cupon_carrito_activo', 'pm_cupon_carrito_pct', 'pm_carrito_abandono_horas']),
  ]);
  if (error) return <Aviso tipo="alerta">Falta correr la migración 0036 en Supabase. ({error.message})</Aviso>;
  const a = Object.fromEntries(((ajustes ?? []) as { clave: string; valor: number }[]).map((x) => [x.clave, Number(x.valor)]));
  const lista = (data ?? []) as CarritoAbandonado[];
  const conPermiso = lista.filter((c) => c.acepta_whatsapp && c.telefono);
  return (
    <div className="space-y-4">
      <p className="text-sm text-carbon-500">
        Carritos sin cambios hace más de {a.pm_carrito_abandono_horas ?? 24} h. Solo se puede escribir a quienes aceptaron recibir avisos por WhatsApp
        ({conPermiso.length} de {lista.length}). El botón abre WhatsApp con el mensaje listo y marca el carrito como contactado.
        {a.pm_cupon_carrito_activo ? ` Incluye un cupón personal de ${a.pm_cupon_carrito_pct ?? 5}%.` : ' El cupón automático está apagado (Promociones → Automatización).'}
      </p>
      <ListaCarritos lista={conPermiso} sitio={process.env.NEXT_PUBLIC_SITE_URL || 'https://www.pasamanos.com.py'} conCupon={!!a.pm_cupon_carrito_activo} />
      {lista.length > conPermiso.length && (
        <p className="text-[12px] text-carbon-500">{lista.length - conPermiso.length === 1 ? '1 carrito abandonado más es de una persona que no aceptó avisos o no tiene celular cargado.' : `${lista.length - conPermiso.length} carritos abandonados más son de personas que no aceptaron avisos o no tienen celular cargado.`}</p>
      )}
    </div>
  );
}
