import { requerirAdmin } from '@/lib/sesion';
import { fecha } from '@/lib/format';
import { ESTADOS_PROVEEDOR, type Proveedor } from '@/lib/lotes';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { BotonAccion } from '../../Boton';
import { guardarProveedor, revisarProveedor } from '../actions';

export const dynamic = 'force-dynamic';

export default async function ProveedoresAdmin() {
  const { supabase } = await requerirAdmin();
  const [{ data }, { data: ls }] = await Promise.all([
    supabase.from('proveedores').select('*').order('creado_en', { ascending: false }),
    supabase.from('lotes').select('proveedor_id, estado'),
  ]);
  const provs = (data ?? []) as (Proveedor & { consignacion: boolean })[];
  const lotesDe = (id: string) => (ls ?? []).filter((l) => l.proveedor_id === id);
  const orden = { pendiente: 0, aprobado: 1, rechazado: 2, suspendido: 3 };
  provs.sort((a, b) => orden[a.estado] - orden[b.estado]);

  return (
    <div className="space-y-5">
      <p className="text-sm text-carbon-500">
        Los proveedores piden el alta desde <b>pasamanos.com.py/proveedor</b>. Al aprobarlos pueden cargar lotes. Los compradores nunca ven sus datos.
      </p>
      <div className="grid gap-3 lg:grid-cols-2">
        {provs.map((p) => {
          const ls = lotesDe(p.id);
          return (
            <div key={p.id} className="tarjeta space-y-2 p-4 text-sm">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-bold text-violeta">{p.nombre}</p>
                  <p className="text-carbon-500">{[p.razon_social, p.ruc && `RUC ${p.ruc}`, p.rubro].filter(Boolean).join(' · ') || 'Cargado por el admin'}</p>
                </div>
                <Etiqueta tono={ESTADOS_PROVEEDOR[p.estado].tono}>{ESTADOS_PROVEEDOR[p.estado].nombre}</Etiqueta>
              </div>
              <p>{p.telefono || p.contacto}{p.email ? ` · ${p.email}` : ''}</p>
              {p.deposito_direccion && <p className="text-carbon-500">Depósito: {p.deposito_direccion}, {p.deposito_ciudad} ({p.deposito_departamento}){p.deposito_referencia ? ` · ${p.deposito_referencia}` : ''}</p>}
              <p className="text-[12px] text-carbon-500">
                {p.perfil_id ? `Con cuenta · pidió el alta el ${fecha(p.creado_en)}` : 'Sin cuenta (solo catálogo de reventa)'} · {ls.length} lotes ({ls.filter((l) => l.estado === 'aprobado').length} aprobados)
              </p>
              {p.motivo && <p className="text-[12px] text-error">Motivo: {p.motivo}</p>}
              {p.perfil_id && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {p.estado !== 'aprobado' && <BotonAccion accion={revisarProveedor} args={[p.id, 'aprobado']} texto="Aprobar" clase="btn-acento h-9 px-4 text-[13px]" confirmar={`¿Aprobar a ${p.nombre} como proveedor?`} />}
                  {p.estado === 'pendiente' && <BotonAccion accion={revisarProveedor} args={[p.id, 'rechazado']} texto="Pedir correcciones" clase="btn-secundario h-9 px-3 text-[13px]" pedirTexto="¿Qué tiene que corregir?" />}
                  {p.estado === 'aprobado' && <BotonAccion accion={revisarProveedor} args={[p.id, 'suspendido']} texto="Suspender" clase="btn-secundario h-9 px-3 text-[13px] text-error" pedirTexto="Motivo de la suspensión (sus lotes aprobados se pausan)" />}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <section className="tarjeta space-y-3 p-5">
        <h2 className="text-lg font-extrabold text-tinta">Agregar proveedor sin cuenta</h2>
        <p className="text-[13px] text-carbon-500">Para el catálogo de reventa que carga el admin. Para vender lotes, el proveedor tiene que pedir el alta con su cuenta.</p>
        <form action={guardarProveedor} className="grid gap-2 sm:grid-cols-2">
          <input name="nombre" className="campo" placeholder="Nombre" required maxLength={80} />
          <input name="contacto" className="campo" placeholder="Contacto (celular, Instagram…)" maxLength={120} />
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="consignacion" defaultChecked /> En consignación</label>
          <button className="btn-secundario h-12 px-4">Agregar proveedor</button>
        </form>
      </section>
    </div>
  );
}
