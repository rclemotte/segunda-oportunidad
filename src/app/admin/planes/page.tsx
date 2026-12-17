import { requerirAdmin } from '@/lib/sesion';
import { CODIGOS_PLAN } from '@/lib/catalogo';
import { cargarPlanes, cargarTopeComision } from '@/lib/planes';
import { guardarDiasPrueba, guardarPlan, guardarTopeComision } from '../actions';

export const dynamic = 'force-dynamic';

const OPCIONES = [
  { k: 'muestra_tienda', label: 'Tienda propia (nombre visible y /tienda/nombre)' },
  { k: 'inventario', label: 'Inventario (stock, SKU, costo)' },
  { k: 'punto_venta', label: 'Punto de venta, caja y clientes' },
  { k: 'destaca', label: 'Aparece en "Tiendas de tu ciudad" y en la portada' },
  { k: 'tendencias', label: 'Panel de tendencias' },
  { k: 'revende', label: 'Puede revender en Mayoristas' },
  { k: 'descuento_cantidad', label: 'Puede ofrecer descuento por llevar varias prendas' },
  { k: 'vence_publicacion', label: 'Las publicaciones vencen (a los días de arriba)' },
] as const;

export default async function PlanesAdmin({ searchParams }: { searchParams: { tab?: string } }) {
  const tab = searchParams.tab === 'prueba' || searchParams.tab === 'comision' ? searchParams.tab : 'planes';
  const { supabase } = await requerirAdmin();
  const [planes, tope, { data: prueba }] = await Promise.all([
    cargarPlanes(supabase),
    cargarTopeComision(supabase),
    supabase.from('ajustes').select('valor').eq('clave', 'dias_prueba').maybeSingle(),
  ]);
  const diasPrueba = Number(prueba?.valor ?? 15);
  const planPrueba = CODIGOS_PLAN.map((c) => planes[c]).find((p) => p.prueba);

  return (
    <div className="space-y-6">
      {tab === 'comision' && (
        <section className="tarjeta space-y-3 p-5">
          <h2 className="text-lg font-extrabold text-tinta">Promoción de comisión</h2>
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
      )}

      {tab === 'prueba' && (
        <section className="tarjeta space-y-3 p-5">
          <h2 className="text-lg font-extrabold text-tinta">Prueba gratis</h2>
          <p className="text-sm text-carbon-500">
            Cada tienda la puede usar una sola vez. Hoy activa el plan <b>{planPrueba?.nombre ?? 'ninguno (marcá uno abajo)'}</b>; se cambia con la casilla
            “Trae la prueba gratis” de cada plan. 0 días = sin prueba.
          </p>
          <form action={guardarDiasPrueba} className="flex flex-wrap items-end gap-3">
            <label>
              <span className="etiqueta-campo">Días de prueba</span>
              <input name="dias" className="campo w-32" inputMode="numeric" defaultValue={diasPrueba} />
            </label>
            <button className="btn-primario h-12 px-5">Guardar</button>
          </form>
        </section>
      )}

      {tab === 'planes' && (
        <div className="grid gap-4 lg:grid-cols-2">
          {CODIGOS_PLAN.map((codigo) => {
            const p = planes[codigo];
            return (
              <form key={codigo} action={guardarPlan} className="tarjeta space-y-3 p-5 text-sm">
                <input type="hidden" name="codigo" value={codigo} />
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-extrabold text-tinta">
                    {p.nombre}
                    {!p.visible && <span className="ml-2 text-[12px] font-bold text-carbon-500">(oculto)</span>}
                  </h2>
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
                    <input name="max_productos" className="campo" inputMode="numeric" defaultValue={p.max_productos_base ?? ''} />
                  </label>
                  <label>
                    <span className="etiqueta-campo">Máx. destacados</span>
                    <input name="max_destacados" className="campo" inputMode="numeric" defaultValue={p.max_destacados} />
                  </label>
                  <label>
                    <span className="etiqueta-campo">Días de cada publicación</span>
                    <input name="dias_publicacion" className="campo" inputMode="numeric" defaultValue={p.dias_publicacion} />
                  </label>
                  <div className="col-span-2 grid grid-cols-2 gap-3 rounded-2xl bg-fondo p-3">
                    <p className="col-span-2 text-[12px] text-carbon-500">
                      <b className="text-tinta">Promoción de publicaciones.</b> Hasta el día que pongas, el plan permite más productos; al día siguiente vuelve solo al
                      máximo de arriba. Vacío = sin promo.
                      {p.promo_vigente && <b className="text-violeta"> Hoy rige: hasta {p.max_productos}.</b>}
                    </p>
                    <label>
                      <span className="etiqueta-campo">Máx. productos en promo</span>
                      <input name="promo_max_productos" className="campo" inputMode="numeric" defaultValue={p.promo_max_productos ?? ''} />
                    </label>
                    <label>
                      <span className="etiqueta-campo">Promo hasta el (inclusive)</span>
                      <input name="promo_hasta" type="date" className="campo" defaultValue={p.promo_hasta ?? ''} />
                    </label>
                  </div>
                  {codigo !== 'ninguno' && (
                    <label className="col-span-2 rounded-2xl bg-fondo p-3">
                      <span className="etiqueta-campo">Sin mensualidad hasta el (inclusive)</span>
                      <input name="gratis_hasta" type="date" className="campo max-w-xs" defaultValue={p.gratis_hasta ?? ''} />
                      <span className="mt-1 block text-[12px] text-carbon-500">
                        Hasta ese día el vendedor activa este plan solo, sin transferencia, y le dura hasta esa fecha. La comisión se cobra igual. Vacío = se paga.
                        {p.gratis_vigente && <b className="text-violeta"> Hoy está gratis.</b>}
                      </span>
                    </label>
                  )}
                  <label className="col-span-2">
                    <span className="etiqueta-campo">Frase corta (se ve al elegir plan)</span>
                    <input name="descripcion" className="campo" maxLength={140} defaultValue={p.descripcion} />
                  </label>
                </div>
                {codigo !== 'ninguno' && (
                  <div className="space-y-1.5 rounded-2xl bg-fondo p-3">
                    <label className="flex items-center gap-2">
                      <input type="checkbox" name="visible" defaultChecked={p.visible} className="h-4 w-4 accent-violeta" /> Se ofrece al elegir suscripción
                    </label>
                    <label className="flex items-center gap-2">
                      <input type="checkbox" name="prueba" defaultChecked={p.prueba} className="h-4 w-4 accent-violeta" /> Trae la prueba gratis
                    </label>
                  </div>
                )}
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
      )}
    </div>
  );
}
