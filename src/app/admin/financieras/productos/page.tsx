import Link from 'next/link';
import { requerirAdmin } from '@/lib/sesion';
import { fecha, gs } from '@/lib/format';
import { Aviso } from '@/components/ui/Aviso';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { PUBLICOS, TIPOS_PRODUCTO } from '@/lib/financieras';
import { EstadoProducto } from './EstadoProducto';
import { FormIngreso } from './FormIngreso';
import { estadoIngresoReferido } from '../actions';

export const dynamic = 'force-dynamic';

type Producto = {
  id: string; entidad_id: string; tipo: string; titulo: string; publico: string[]; enlace_url: string; autorizado: boolean; remunerado: boolean;
  remuneracion: string; estado: string; hasta: string | null; entidades_financieras: { nombre: string; estado: string } | null;
};
type Resumen = { producto_id: string; ultimos_30: number; total: number; confirmadas: number };
type Ingreso = {
  id: string; periodo: string; clientes: number; monto_gs: number; estado: string; factura: string; nota: string; cobrado_en: string | null;
  entidades_financieras: { nombre: string } | null; productos_financieros: { titulo: string } | null;
};
const ESTADO: Record<string, { n: string; t: 'ok' | 'alerta' | 'error' | 'violeta' }> = {
  borrador: { n: 'Borrador', t: 'violeta' },
  publicado: { n: 'Publicado', t: 'ok' },
  pausado: { n: 'Pausado', t: 'alerta' },
};
const mes = (iso: string) => {
  const t = new Date(`${iso}T12:00:00`).toLocaleDateString('es-PY', { month: 'long', year: 'numeric' });
  return t.charAt(0).toUpperCase() + t.slice(1);
};

/** Admin → Entidades financieras → Productos y referidos (0056) */
export default async function ProductosAdmin() {
  const { supabase } = await requerirAdmin();
  const [{ data, error }, { data: res }, { data: ing }, { data: ents }] = await Promise.all([
    supabase.from('productos_financieros').select('*, entidades_financieras(nombre, estado)').order('estado').order('orden').order('titulo'),
    supabase.rpc('referidos_resumen'),
    supabase.from('ingresos_referidos').select('*, entidades_financieras(nombre), productos_financieros(titulo)').order('periodo', { ascending: false }).limit(60),
    supabase.from('entidades_financieras').select('id, nombre').order('nombre'),
  ]);
  if (error) return <Aviso tipo="alerta">Falta correr la migración 0056 en Supabase. ({error.message})</Aviso>;
  const productos = (data ?? []) as unknown as Producto[];
  const resumen = new Map(((res ?? []) as Resumen[]).map((r) => [r.producto_id, r]));
  const ingresos = (ing ?? []) as unknown as Ingreso[];
  const entidades = (ents ?? []) as { id: string; nombre: string }[];
  const aCobrar = ingresos.filter((i) => i.estado === 'a_cobrar').reduce((s, i) => s + Number(i.monto_gs), 0);
  const cobrado = ingresos.filter((i) => i.estado === 'cobrado').reduce((s, i) => s + Number(i.monto_gs), 0);

  return (
    <div className="space-y-8">
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="max-w-2xl text-sm text-carbon-500">
            Cuentas, tarjetas, créditos comerciales y capital operativo que ofrecen las entidades. Pasamanos solo deriva a la página oficial con su
            código de referido: no evalúa ni aprueba créditos. Se publica con enlace oficial y autorización de la entidad.
          </p>
          <Link href="/admin/financieras/productos/nuevo" className="btn-primario">+ Nuevo producto</Link>
        </div>
        {!productos.length ? (
          <div className="tarjeta p-6 text-sm text-carbon-500">Todavía no cargaste productos. Por ejemplo: «Asociate a la Cooperativa Universitaria» o «Crédito para comercios».</div>
        ) : (
          <div className="tarjeta divide-y divide-carbon/5">
            {productos.map((p) => {
              const r = resumen.get(p.id);
              const e = ESTADO[p.estado] ?? ESTADO.borrador;
              const puede = p.autorizado && !!p.enlace_url && p.entidades_financieras?.estado !== 'suspendida';
              return (
                <div key={p.id} className="flex flex-wrap items-start justify-between gap-3 p-4 text-sm">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link href={`/admin/financieras/productos/${p.id}`} className="font-extrabold text-violeta hover:underline">{p.titulo}</Link>
                      <Etiqueta tono={e.t}>{e.n}</Etiqueta>
                      {!p.autorizado && <Etiqueta tono="alerta">Sin autorización</Etiqueta>}
                      {!p.enlace_url && <Etiqueta tono="alerta">Sin enlace</Etiqueta>}
                    </div>
                    <p className="text-[12px] text-carbon-500">
                      {[
                        p.entidades_financieras?.nombre,
                        TIPOS_PRODUCTO[p.tipo]?.nombre,
                        p.publico.map((x) => PUBLICOS[x]).join(', '),
                        p.hasta ? `hasta ${fecha(p.hasta)}` : '',
                        p.remunerado ? `paga: ${p.remuneracion || 'sí'}` : '',
                      ].filter(Boolean).join(' · ')}
                    </p>
                    <p className="text-[12px]">
                      <b>{r?.ultimos_30 ?? 0}</b> derivaciones en 30 días · <b>{r?.total ?? 0}</b> en total · <b>{r?.confirmadas ?? 0}</b> confirmadas
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Link href={`/admin/financieras/productos/${p.id}`} className="chip">Editar</Link>
                    <EstadoProducto id={p.id} estado={p.estado} puedePublicar={puede} />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className="space-y-4">
        <div>
          <h2 className="text-lg font-extrabold text-violeta">Ingresos por referidos</h2>
          <p className="max-w-2xl text-sm text-carbon-500">
            Lo que pagan las entidades por clientes nuevos se anota acá, aparte de las comisiones de ventas. Cómo se factura y qué IVA lleva lo define
            el contador.
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="tarjeta p-4"><p className="text-[12px] font-bold text-carbon-500">A cobrar</p><p className="text-xl font-extrabold text-violeta">{gs(aCobrar)}</p></div>
          <div className="tarjeta p-4"><p className="text-[12px] font-bold text-carbon-500">Cobrado</p><p className="text-xl font-extrabold text-ok">{gs(cobrado)}</p></div>
        </div>
        <FormIngreso entidades={entidades} productos={productos.map((p) => ({ id: p.id, titulo: p.titulo, entidad_id: p.entidad_id }))} />
        {ingresos.length > 0 && (
          <div className="tarjeta overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="text-left text-[12px] text-carbon-500">
                <tr><th className="p-3">Mes</th><th>Entidad</th><th>Clientes</th><th className="pr-6 text-right">Monto</th><th>Factura</th><th>Estado</th><th /></tr>
              </thead>
              <tbody>
                {ingresos.map((i) => (
                  <tr key={i.id} className={`border-t border-carbon/5 ${i.estado === 'anulado' ? 'opacity-50' : ''}`}>
                    <td className="p-3">{mes(i.periodo)}</td>
                    <td>{i.entidades_financieras?.nombre}{i.productos_financieros ? <span className="block text-[12px] text-carbon-500">{i.productos_financieros.titulo}</span> : null}</td>
                    <td>{i.clientes || '—'}</td>
                    <td className="pr-6 text-right font-bold">{gs(i.monto_gs)}</td>
                    <td>{i.factura || '—'}</td>
                    <td>{i.estado === 'cobrado' ? <Etiqueta tono="ok">Cobrado {i.cobrado_en ? fecha(i.cobrado_en) : ''}</Etiqueta> : i.estado === 'anulado' ? <Etiqueta tono="error">Anulado</Etiqueta> : <Etiqueta tono="alerta">A cobrar</Etiqueta>}</td>
                    <td className="p-2 text-right">
                      {i.estado === 'a_cobrar' && (
                        <span className="inline-flex gap-1.5">
                          <form action={estadoIngresoReferido}><input type="hidden" name="id" value={i.id} /><input type="hidden" name="estado" value="cobrado" /><button className="chip chip-activo">Cobrado</button></form>
                          <form action={estadoIngresoReferido}><input type="hidden" name="id" value={i.id} /><input type="hidden" name="estado" value="anulado" /><button className="chip">Anular</button></form>
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
