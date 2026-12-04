import Link from 'next/link';
import { Package, Plus } from 'lucide-react';
import { requerirAdmin } from '@/lib/sesion';
import { gs } from '@/lib/format';
import { nombreCategoria } from '@/lib/catalogo';
import { urlFoto } from '@/lib/storage';
import type { ProductoMayorista } from '@/lib/mayoristas';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { Kpi } from '@/components/ui/Kpi';
import { Vacio } from '@/components/ui/Vacio';
import { BotonAccion } from '../Boton';
import { alternarProductoMayorista, guardarEnvioMayorista, guardarProveedor } from './actions';

export const dynamic = 'force-dynamic';

type Costo = { producto_id: string; proveedor_id: string | null; costo_proveedor_gs: number | null };
type Proveedor = { id: string; nombre: string; contacto: string; consignacion: boolean };

export default async function MayoristasAdmin() {
  const { supabase } = await requerirAdmin();
  const [{ data: prods }, { data: costos }, { data: provs }, { data: envio }, { data: pedidos }] = await Promise.all([
    supabase.from('productos_mayoristas').select('*').order('creado_en', { ascending: false }),
    supabase.from('productos_mayoristas_costos').select('*'),
    supabase.from('proveedores').select('*').order('nombre'),
    supabase.from('ajustes').select('valor').eq('clave', 'mayoristas_envio_gs').maybeSingle(),
    supabase.from('pedidos_mayoristas').select('estado, cantidad, precio_mayorista_gs, ganancia_gs, producto_id'),
  ]);
  const productos = (prods ?? []) as ProductoMayorista[];
  const costoDe = new Map(((costos ?? []) as Costo[]).map((c) => [c.producto_id, c]));
  const proveedores = (provs ?? []) as Proveedor[];
  const nombreProv = new Map(proveedores.map((p) => [p.id, p.nombre]));

  const entregados = (pedidos ?? []).filter((p) => p.estado === 'entregado');
  const facturado = entregados.reduce((a, p) => a + p.precio_mayorista_gs * p.cantidad, 0);
  const margen = entregados.reduce((a, p) => {
    const c = costoDe.get(p.producto_id)?.costo_proveedor_gs;
    return c == null ? a : a + (p.precio_mayorista_gs - c) * p.cantidad;
  }, 0);
  const enCurso = (pedidos ?? []).filter((p) => ['nuevo', 'confirmado', 'en_camino'].includes(p.estado)).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2">
        <Link href="/admin/mayoristas/pedidos" className="btn-primario h-10 px-4 text-sm">Pedidos de revendedores{enCurso ? ` (${enCurso})` : ''}</Link>
        <Link href="/admin/mayoristas/nuevo" className="btn-lima h-10 px-4 text-sm"><Plus className="h-4 w-4" /> Nuevo producto</Link>
        <Link href="/mayoristas" className="btn-secundario h-10 px-4 text-sm">Ver como revendedor ↗</Link>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi titulo="Productos activos" valor={String(productos.filter((p) => p.activo).length)} nota={`${productos.reduce((a, p) => a + p.stock, 0)} unidades en stock`} />
        <Kpi titulo="Pedidos en curso" valor={String(enCurso)} />
        <Kpi titulo="Vendido a precio mayorista" valor={gs(facturado)} nota={`${entregados.length} entregados`} />
        <Kpi titulo="Margen Pasamanos" valor={gs(margen)} nota="mayorista − costo proveedor" />
      </div>

      {productos.length ? (
        <div className="tarjeta overflow-x-auto">
          <table className="w-full min-w-[820px] text-sm">
            <thead className="text-left text-[12px] text-carbon-500">
              <tr className="border-b border-carbon/10">
                <th className="p-3">Producto</th>
                <th className="p-3">Proveedor</th>
                <th className="p-3 text-right">Costo</th>
                <th className="p-3 text-right">Mayorista</th>
                <th className="p-3 text-right">Sugerido</th>
                <th className="p-3 text-right">Stock</th>
                <th className="p-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-carbon/5">
              {productos.map((p) => {
                const c = costoDe.get(p.id);
                return (
                  <tr key={p.id} className={p.activo ? '' : 'opacity-60'}>
                    <td className="p-3">
                      <Link href={`/admin/mayoristas/${p.id}`} className="flex items-center gap-3">
                        <img src={urlFoto(p.fotos[0])} alt="" className="h-12 w-10 rounded-lg bg-lavanda object-cover" />
                        <span>
                          <b className="text-violeta">{p.titulo}</b>
                          <span className="block text-[12px] text-carbon-500">{nombreCategoria(p.categoria)}{p.talles.length ? ` · ${p.talles.join(', ')}` : ''}</span>
                        </span>
                      </Link>
                    </td>
                    <td className="p-3">{c?.proveedor_id ? nombreProv.get(c.proveedor_id) : '—'}</td>
                    <td className="p-3 text-right">{c?.costo_proveedor_gs != null ? gs(c.costo_proveedor_gs) : '—'}</td>
                    <td className="p-3 text-right font-bold">{gs(p.precio_mayorista_gs)}</td>
                    <td className="p-3 text-right">{gs(p.precio_sugerido_gs)}</td>
                    <td className="p-3 text-right">{p.stock === 0 ? <Etiqueta tono="error">Agotado</Etiqueta> : p.stock}</td>
                    <td className="p-3 text-right">
                      <BotonAccion
                        accion={alternarProductoMayorista}
                        args={[p.id, p.activo ? 'no' : 'si']}
                        texto={p.activo ? 'Pausar' : 'Activar'}
                        clase="btn-secundario h-9 px-3 text-[13px]"
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <Vacio icono={Package} titulo="Todavía no cargaste productos mayoristas" accion={{ href: '/admin/mayoristas/nuevo', label: 'Cargar el primero' }} />
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="tarjeta space-y-3 p-5">
          <h2 className="text-lg font-extrabold text-violeta">Proveedores</h2>
          <p className="text-[13px] text-carbon-500">Solo los ve el admin. Los revendedores nunca ven proveedor ni costo.</p>
          {proveedores.length > 0 && (
            <ul className="divide-y divide-carbon/5 text-sm">
              {proveedores.map((p) => (
                <li key={p.id} className="flex justify-between py-2">
                  <span><b>{p.nombre}</b> <span className="text-carbon-500">{p.contacto}</span></span>
                  {p.consignacion && <Etiqueta tono="violeta">Consignación</Etiqueta>}
                </li>
              ))}
            </ul>
          )}
          <form action={guardarProveedor} className="grid gap-2 sm:grid-cols-2">
            <input name="nombre" className="campo" placeholder="Nombre" required maxLength={80} />
            <input name="contacto" className="campo" placeholder="Contacto (celular, Instagram…)" maxLength={120} />
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="consignacion" defaultChecked /> En consignación</label>
            <button className="btn-secundario h-12 px-4">Agregar proveedor</button>
          </form>
        </section>
        <section className="tarjeta space-y-3 p-5">
          <h2 className="text-lg font-extrabold text-violeta">Envío</h2>
          <p className="text-[13px] text-carbon-500">Lo que se le cobra al cliente final por la entrega, sumado al precio del revendedor. No afecta a los pedidos ya hechos.</p>
          <form action={guardarEnvioMayorista} className="flex flex-wrap items-end gap-3">
            <label>
              <span className="etiqueta-campo">Envío (Gs.)</span>
              <input name="envio" className="campo w-40" inputMode="numeric" defaultValue={Number(envio?.valor ?? 5000)} />
            </label>
            <button className="btn-primario h-12 px-5">Guardar</button>
          </form>
        </section>
      </div>
    </div>
  );
}
