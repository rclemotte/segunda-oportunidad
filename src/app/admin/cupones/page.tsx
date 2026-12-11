import { requerirAdmin } from '@/lib/sesion';
import { gs, fecha } from '@/lib/format';
import { Aviso } from '@/components/ui/Aviso';
import { alternarCuponAdmin, crearCuponAdmin } from '../actions';

export const dynamic = 'force-dynamic';

type Cupon = {
  id: string; codigo: string; descripcion: string; tipo: 'pct' | 'monto'; valor: number; tope_gs: number | null; minimo_gs: number;
  desde: string | null; hasta: string | null; usos_max: number | null; por_persona: number; financia: string; pasamanos_pct: number;
  planes: string[] | null; primera_compra: boolean; solo_club: boolean; origen: string; activo: boolean; comprador_id: string | null;
  vendedores: { alias: string } | null; perfiles: { email: string } | null; cupon_usos: { estado: string; monto_gs: number; pasamanos_gs: number }[];
};

const FINANCIA: Record<string, string> = { pasamanos: 'Pasamanos', vendedor: 'La tienda', compartido: 'Compartido' };
const ORIGEN: Record<string, string> = { manual: 'Admin', bienvenida: 'Bienvenida', carrito: 'Carrito abandonado', tienda: 'Creado por la tienda' };
const PLANES: Record<string, string> = { ninguno: 'Ocasional', emprende: 'Habitual', pro: 'Profesional' };

/** Admin → Cupones (0036): de Pasamanos, de tiendas o compartidos; generales o personales; campañas por plan */
export default async function CuponesAdmin({ searchParams }: { searchParams: { ver?: string } }) {
  const { supabase } = await requerirAdmin();
  const ver = searchParams.ver === 'carrito' ? 'carrito' : searchParams.ver === 'tiendas' ? 'tiendas' : 'pasamanos';
  let q = supabase
    .from('cupones')
    .select('*, vendedores(alias), perfiles!cupones_comprador_id_fkey(email), cupon_usos(estado, monto_gs, pasamanos_gs)')
    .order('creado_en', { ascending: false })
    .limit(200);
  q = ver === 'carrito' ? q.eq('origen', 'carrito') : ver === 'tiendas' ? q.not('vendedor_id', 'is', null) : q.is('vendedor_id', null).neq('origen', 'carrito');
  const [{ data, error }, { data: tiendas }] = await Promise.all([q, supabase.from('vendedores').select('perfil_id, alias').order('alias').limit(500)]);
  if (error) return <Aviso tipo="alerta">Falta correr la migración 0036 en Supabase. ({error.message})</Aviso>;
  const cupones = (data ?? []) as Cupon[];

  return (
    <div className="space-y-6">
      <nav className="flex flex-wrap gap-2">
        {[
          ['pasamanos', 'De Pasamanos'],
          ['tiendas', 'De tiendas'],
          ['carrito', 'Carritos abandonados'],
        ].map(([k, t]) => (
          <a key={k} href={`/admin/cupones?ver=${k}`} className={`chip ${ver === k ? 'chip-activo' : ''}`}>
            {t}
          </a>
        ))}
      </nav>

      <section className="tarjeta overflow-x-auto p-5">
        {!cupones.length ? (
          <p className="text-sm text-carbon-500">No hay cupones acá todavía.</p>
        ) : (
          <table className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="text-left text-[12px] text-carbon-500">
                <th className="py-1 font-semibold">Código</th>
                <th className="py-1 font-semibold">Descuento</th>
                <th className="py-1 font-semibold">Condiciones</th>
                <th className="py-1 font-semibold">Lo paga</th>
                <th className="py-1 text-right font-semibold">Usos</th>
                <th className="py-1 text-right font-semibold">Descontado</th>
                <th className="py-1"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-carbon/5">
              {cupones.map((c) => {
                const usos = c.cupon_usos.filter((u) => u.estado === 'usado');
                const cond = [
                  c.minimo_gs ? `desde ${gs(c.minimo_gs)}` : '',
                  c.primera_compra ? 'primera compra' : '',
                  c.solo_club ? 'solo socios' : '',
                  c.perfiles?.email ? `solo ${c.perfiles.email}` : '',
                  c.vendedores?.alias ? `tienda ${c.vendedores.alias}` : '',
                  c.planes?.length ? `tiendas ${c.planes.map((p) => PLANES[p] ?? p).join('/')}` : '',
                  c.hasta ? `hasta ${fecha(c.hasta)}` : '',
                  ORIGEN[c.origen] ?? '',
                ].filter(Boolean);
                return (
                  <tr key={c.id} className={c.activo ? '' : 'opacity-60'}>
                    <td className="py-2 font-extrabold tracking-wide text-violeta">{c.codigo}</td>
                    <td className="py-2">
                      {c.tipo === 'pct' ? `${c.valor}%` : gs(c.valor)}
                      {c.tope_gs ? ` (máx. ${gs(c.tope_gs)})` : ''}
                    </td>
                    <td className="py-2 text-[12px] text-carbon-500">{cond.join(' · ')}</td>
                    <td className="py-2">{FINANCIA[c.financia]}{c.financia === 'compartido' ? ` (${c.pasamanos_pct}% Pasamanos)` : ''}</td>
                    <td className="py-2 text-right">
                      {usos.length}
                      {c.usos_max ? ` / ${c.usos_max}` : ''}
                    </td>
                    <td className="py-2 text-right">
                      {gs(usos.reduce((s, u) => s + Number(u.monto_gs), 0))}
                      {usos.some((u) => u.pasamanos_gs) && <span className="block text-[11px] text-carbon-500">Pasamanos {gs(usos.reduce((s, u) => s + Number(u.pasamanos_gs), 0))}</span>}
                    </td>
                    <td className="py-2 text-right">
                      <form action={alternarCuponAdmin}>
                        <input type="hidden" name="id" value={c.id} />
                        <input type="hidden" name="activo" value={c.activo ? '0' : '1'} />
                        <button className={`chip ${c.activo ? 'chip-activo' : ''}`}>{c.activo ? 'Activo' : 'Apagado'}</button>
                      </form>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>

      <form action={crearCuponAdmin} className="tarjeta space-y-4 p-5">
        <h2 className="text-lg font-extrabold text-violeta">Nuevo cupón</h2>
        <p className="text-sm text-carbon-500">
          Sin tienda lo paga Pasamanos: pasa por el motor de rentabilidad y usa el presupuesto del aporte (si está en 0, no descuenta). No se suma a otro
          descuento de Pasamanos en la misma compra. Para una campaña con tiendas Habitual o Profesional, marcá los planes.
        </p>
        <div className="grid gap-4 sm:grid-cols-3">
          <Campo label="Código"><input name="codigo" required className="campo uppercase" placeholder="VERANO10" /></Campo>
          <Campo label="Tipo">
            <select name="tipo" className="campo"><option value="pct">Porcentaje</option><option value="monto">Monto fijo (Gs.)</option></select>
          </Campo>
          <Campo label="Valor"><input name="valor" required className="campo" inputMode="decimal" placeholder="10" /></Campo>
          <Campo label="Máximo a descontar (Gs., opcional)"><input name="tope_gs" className="campo" inputMode="numeric" /></Campo>
          <Campo label="Compra mínima (Gs.)"><input name="minimo_gs" className="campo" inputMode="numeric" defaultValue="0" /></Campo>
          <Campo label="Descripción (opcional)"><input name="descripcion" className="campo" /></Campo>
          <Campo label="Desde (opcional)"><input type="date" name="desde" className="campo" /></Campo>
          <Campo label="Hasta (opcional)"><input type="date" name="hasta" className="campo" /></Campo>
          <Campo label="Usos en total (opcional)"><input name="usos_max" className="campo" inputMode="numeric" /></Campo>
          <Campo label="Usos por persona"><input name="por_persona" className="campo" inputMode="numeric" defaultValue="1" /></Campo>
          <Campo label="Solo para (email, opcional)"><input name="email" type="email" className="campo" placeholder="cliente@ejemplo.com" /></Campo>
          <Campo label="Tienda (opcional)">
            <select name="vendedor_id" className="campo" defaultValue="">
              <option value="">Todas (lo paga Pasamanos)</option>
              {((tiendas ?? []) as { perfil_id: string; alias: string }[]).map((t) => (
                <option key={t.perfil_id} value={t.perfil_id}>{t.alias}</option>
              ))}
            </select>
          </Campo>
          <Campo label="Si es de una tienda, lo paga">
            <select name="financia" className="campo"><option value="vendedor">La tienda</option><option value="compartido">Compartido</option></select>
          </Campo>
          <Campo label="Parte de Pasamanos si es compartido (%)"><input name="pasamanos_pct" className="campo" inputMode="numeric" defaultValue="50" /></Campo>
        </div>
        <div className="flex flex-wrap gap-4 text-sm">
          {Object.entries(PLANES).map(([k, n]) => (
            <label key={k} className="flex items-center gap-2"><input type="checkbox" name={`plan_${k}`} className="h-4 w-4 accent-violeta" /> Solo tiendas {n}</label>
          ))}
          <label className="flex items-center gap-2"><input type="checkbox" name="primera_compra" className="h-4 w-4 accent-violeta" /> Solo primera compra</label>
          <label className="flex items-center gap-2"><input type="checkbox" name="solo_club" className="h-4 w-4 accent-violeta" /> Solo socios del Club</label>
        </div>
        <button className="btn-primario w-full">Crear cupón</button>
      </form>
    </div>
  );
}

function Campo({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="etiqueta-campo">{label}</span>
      {children}
    </label>
  );
}
