import { requerirAdmin } from '@/lib/sesion';
import { CODIGOS_PLAN } from '@/lib/catalogo';
import { cargarPlanes, cargarTopeComision } from '@/lib/planes';
import { guardarPlan, guardarTopeComision } from '../actions';

export const dynamic = 'force-dynamic';

const OPCIONES = [
  { k: 'muestra_tienda', label: 'Tienda propia (nombre visible y /tienda/nombre)' },
  { k: 'inventario', label: 'Inventario (stock, SKU, costo)' },
  { k: 'punto_venta', label: 'Punto de venta, caja y clientes' },
  { k: 'destaca', label: 'Sale primero y en "Tiendas de tu ciudad"' },
  { k: 'tendencias', label: 'Panel de tendencias' },
  { k: 'vence_publicacion', label: 'Las publicaciones vencen a los 7 días' },
] as const;

export default async function PlanesAdmin() {
  const { supabase } = await requerirAdmin();
  const [planes, tope] = await Promise.all([cargarPlanes(supabase), cargarTopeComision(supabase)]);

  return (
    <div className="space-y-6">
      <section className="tarjeta space-y-3 p-5">
        <h2 className="text-lg font-extrabold text-violeta">Promoción de comisión</h2>
        <p className="text-sm text-carbon-500">
          Si ponés un tope, ningún vendedor paga más que ese porcentaje (por ejemplo 10% durante los primeros 90 días). 0 = sin tope. Se aplica a las compras
          nuevas; las ya hechas no cambian.
        </p>
        <form action={guardarTopeComision} className="flex flex-wrap items-end gap-3">
          <label>
            <span className="etiqueta-campo">Tope de comisión (%)</span>
            <input name="tope" className="campo w-32" inputMode="decimal" defaultValue={tope} />
          </label>
          <button className="btn-primario h-12 px-5">Guardar</button>
        </form>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        {CODIGOS_PLAN.map((codigo) => {
          const p = planes[codigo];
          return (
            <form key={codigo} action={guardarPlan} className="tarjeta space-y-3 p-5 text-sm">
              <input type="hidden" name="codigo" value={codigo} />
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-extrabold text-violeta">{p.nombre}</h2>
                <span className="text-[12px] text-carbon-500">código: {codigo}</span>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label>
                  <span className="etiqueta-campo">Nombre</span>
                  <input name="nombre" className="campo" defaultValue={p.nombre} />
                </label>
                <label>
                  <span className="etiqueta-campo">Precio cada 30 días (Gs.)</span>
                  <input name="precio_gs" className="campo" inputMode="numeric" defaultValue={p.precio_gs} disabled={codigo === 'ninguno'} />
                  {codigo === 'ninguno' && <input type="hidden" name="precio_gs" value={0} />}
                </label>
                <label>
                  <span className="etiqueta-campo">Comisión (%)</span>
                  <input name="comision_pct" className="campo" inputMode="decimal" defaultValue={p.comision_pct} />
                </label>
                <label>
                  <span className="etiqueta-campo">Máx. productos (vacío = sin límite)</span>
                  <input name="max_productos" className="campo" inputMode="numeric" defaultValue={p.max_productos ?? ''} />
                </label>
                <label>
                  <span className="etiqueta-campo">Máx. destacados</span>
                  <input name="max_destacados" className="campo" inputMode="numeric" defaultValue={p.max_destacados} />
                </label>
              </div>
              <div className="space-y-1.5">
                {OPCIONES.map((o) => (
                  <label key={o.k} className="flex items-center gap-2">
                    <input type="checkbox" name={o.k} defaultChecked={p[o.k]} className="h-4 w-4 accent-violeta" /> {o.label}
                  </label>
                ))}
              </div>
              <button className="btn-secundario h-10 w-full">Guardar {p.nombre}</button>
            </form>
          );
        })}
      </div>
    </div>
  );
}
