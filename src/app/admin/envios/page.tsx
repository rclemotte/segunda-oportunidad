import { requerirAdmin } from '@/lib/sesion';
import { gs } from '@/lib/format';
import { MULTIENVIOS } from '@/lib/multienvios';
import { guardarTarifa } from '../actions';

export const dynamic = 'force-dynamic';

type Tarifa = {
  codigo: string;
  nombre: string;
  descripcion: string;
  precio_gs: number;
  activo: boolean;
  orden: number;
  precio_variable?: boolean;
  aliado?: string | null;
};

export default async function EnviosAdmin() {
  const { supabase } = await requerirAdmin();
  const [{ data }, { count }] = await Promise.all([
    supabase.from('tarifas_envio').select('*').order('activo', { ascending: false }).order('orden'),
    supabase.from('sucursales_envio').select('id', { count: 'exact', head: true }).eq('activo', true),
  ]);
  const tarifas = (data ?? []) as Tarifa[];

  return (
    <div className="space-y-4">
      <div className="tarjeta p-5 text-sm text-carbon-500">
        <h2 className="text-lg font-extrabold text-violeta">Formas de envío</h2>
        <p className="mt-1">
          El precio es por paquete: si una compra tiene prendas de dos vendedores, se cobran dos envíos. Los cambios valen para las compras nuevas; las ya hechas
          no cambian. Moto Bolt y Uber Envíos no tienen precio fijo: el comprador le paga al motorista.
        </p>
        <p className="mt-1">
          Multienvíos: {count ?? 0} sucursales activas para retiro.{' '}
          <a href={MULTIENVIOS.sucursalesUrl} target="_blank" rel="noreferrer" className="font-bold text-violeta underline">
            Ver sus sucursales
          </a>
          . Tarifa acordada: hasta 5 kg por paquete; si el vendedor declara más, el envío queda &quot;a cotizar&quot; (se cambia en Horarios y feriados).
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {tarifas.map((t) => (
          <form key={t.codigo} action={guardarTarifa} className={`tarjeta space-y-3 p-5 text-sm ${t.activo ? '' : 'opacity-70'}`}>
            <input type="hidden" name="codigo" value={t.codigo} />
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-extrabold text-violeta">
                {t.nombre}
                {t.aliado === 'multienvios' && (
                  <span className="ml-2 rounded-full bg-lima px-2 py-0.5 align-middle text-[10px] font-extrabold uppercase text-violeta">Aliado</span>
                )}
              </h3>
              <span className="text-[12px] text-carbon-500">
                {t.precio_variable ? 'Según distancia' : gs(t.precio_gs)} · {t.activo ? 'visible' : 'apagada'}
              </span>
            </div>
            <label className="block">
              <span className="etiqueta-campo">Nombre en el checkout</span>
              <input name="nombre" className="campo" defaultValue={t.nombre} />
            </label>
            <label className="block">
              <span className="etiqueta-campo">Descripción</span>
              <input name="descripcion" className="campo" defaultValue={t.descripcion} />
            </label>
            <div className="flex flex-wrap items-end gap-3">
              {!t.precio_variable && (
                <label>
                  <span className="etiqueta-campo">Precio por paquete (Gs.)</span>
                  <input name="precio_gs" className="campo w-40" inputMode="numeric" defaultValue={t.precio_gs} />
                </label>
              )}
              <label className="flex h-12 items-center gap-2 font-semibold">
                <input type="checkbox" name="activo" defaultChecked={t.activo} className="h-4 w-4 accent-violeta" /> Se ofrece en el checkout
              </label>
              <button className="btn-primario ml-auto h-12 px-5">Guardar</button>
            </div>
          </form>
        ))}
      </div>
    </div>
  );
}
