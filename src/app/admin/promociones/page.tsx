import { requerirAdmin } from '@/lib/sesion';
import { Aviso } from '@/components/ui/Aviso';
import { guardarOfertasActivas } from '../actions';

export const dynamic = 'force-dynamic';

/**
 * Admin → Promociones (spec §15). Tanda 1: interruptor de las ofertas de precio.
 * Tanda 2 suma aporte de Pasamanos, motor de rentabilidad y presupuesto.
 */
export default async function PromocionesAdmin() {
  const { supabase } = await requerirAdmin();
  const [{ data: ajuste }, { count: aceptadas }, { data: tiendas }] = await Promise.all([
    supabase.from('ajustes').select('valor').eq('clave', 'ofertas_activas').maybeSingle(),
    supabase.from('ofertas').select('id', { count: 'exact', head: true }).eq('estado', 'aceptada').gt('vence_en', new Date().toISOString()),
    supabase.from('vendedores').select('perfil_id, descuento_2_pct, descuento_3_pct, descuento_4_pct, multiplica_activo'),
  ]);
  const ofertasActivas = Number(ajuste?.valor ?? 1) !== 0;
  const conMultiplica = ((tiendas ?? []) as { descuento_2_pct: number; descuento_3_pct: number; descuento_4_pct: number; multiplica_activo?: boolean }[]).filter(
    (t) => t.multiplica_activo !== false && (Number(t.descuento_2_pct) > 0 || Number(t.descuento_3_pct) > 0 || Number(t.descuento_4_pct) > 0),
  ).length;

  return (
    <div className="space-y-6">
      <section className="tarjeta space-y-3 p-5">
        <h2 className="text-lg font-extrabold text-violeta">Ofertas de precio</h2>
        <p className="text-sm text-carbon-500">
          Con las ofertas apagadas no aparece el botón “Hacer una oferta” y nadie puede negociar precios. Al apagarlas se cancelan las ofertas que esperaban
          respuesta; las ya aceptadas se respetan hasta que vencen{aceptadas ? ` (hoy hay ${aceptadas})` : ''}.
        </p>
        <form action={guardarOfertasActivas} className="flex flex-wrap items-center gap-3">
          <input type="hidden" name="activas" value={ofertasActivas ? '0' : '1'} />
          <span className={`chip ${ofertasActivas ? 'chip-activo' : ''}`}>{ofertasActivas ? 'Encendidas' : 'Apagadas'}</span>
          <button className={ofertasActivas ? 'btn-secundario h-11 px-5' : 'btn-primario h-11 px-5'}>{ofertasActivas ? 'Apagar ofertas' : 'Encender ofertas'}</button>
        </form>
      </section>

      <section className="tarjeta space-y-2 p-5">
        <h2 className="text-lg font-extrabold text-violeta">Pasamanos Multiplica</h2>
        <p className="text-sm text-carbon-500">
          Hoy <b>{conMultiplica}</b> {conMultiplica === 1 ? 'tienda tiene' : 'tiendas tienen'} activo su descuento por llevar varias prendas. Lo paga cada vendedor;
          la comisión se calcula sobre el precio con su descuento.
        </p>
        <Aviso tipo="info">
          Próximamente acá: aporte de Pasamanos para vendedores Ocasionales, presupuesto (arranca en Gs. 0), margen mínimo, costos y reportes.
        </Aviso>
      </section>
    </div>
  );
}
