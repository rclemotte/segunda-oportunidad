import { PackageCheck } from 'lucide-react';
import { requerirAdmin } from '@/lib/sesion';
import { ESTADOS_EN_CURSO } from '@/lib/catalogo';
import { AJUSTES_ENTREGA, INTERRUPTORES_ENTREGA, type Entrega } from '@/lib/entregas';
import { firmarEvidencias, sitioPublico } from '@/lib/entregasServidor';
import { fechaHora } from '@/lib/format';
import { Aviso } from '@/components/ui/Aviso';
import { Vacio } from '@/components/ui/Vacio';
import { BloqueEntrega } from '@/app/logistica/BloqueEntrega';
import type { PedidoLogistica } from '@/app/logistica/tipos';
import { guardarAjustesEntrega } from './actions';

export const dynamic = 'force-dynamic';

const ORDEN: Entrega['estado'][] = ['reclamo', 'escalada', 'pendiente', 'informada', 'revision'];
const GRUPOS: Record<string, string> = {
  reclamo: 'Reclamos del comprador',
  escalada: 'Escaladas: resolución prioritaria',
  pendiente: 'Pendientes: sin respuesta y sin evidencia suficiente',
  informada: 'Informadas: esperando al comprador',
  revision: 'En plazo de revisión',
};

export default async function AdminEntregas({ searchParams }: { searchParams: { tab?: string } }) {
  // Sub-pestañas: todas (por defecto), un estado puntual o "plazos"
  const tab = searchParams.tab === 'plazos' ? 'plazos' : ORDEN.find((e) => e === searchParams.tab) ?? 'todas';
  const { supabase } = await requerirAdmin();
  const [{ data, error }, { data: aj }] = await Promise.all([
    supabase.rpc('pedidos_logistica', { p_estados: ESTADOS_EN_CURSO }),
    supabase.from('ajustes').select('clave, valor').like('clave', 'ent_%'),
  ]);
  const ajustes = Object.fromEntries(((aj ?? []) as { clave: string; valor: number }[]).map((x) => [x.clave, Number(x.valor)]));
  const valor = (clave: string, defecto: number) => ajustes[clave] ?? defecto;
  const casos = ((data ?? []) as PedidoLogistica[]).filter((p) => p.entrega && ORDEN.includes(p.entrega.estado));
  const firmados = await firmarEvidencias(supabase, casos);
  const maxAdmin = valor('ent_admin_max_horas', 24);
  const sinMigracion = !error && (data ?? []).length > 0 && (data as PedidoLogistica[])[0].entrega === undefined;

  return (
    <div className="space-y-6">
      <p className="max-w-3xl text-sm text-carbon-500">
        Entregas informadas por los vendedores y compradores que no responden. Nunca se libera el saldo solo porque el comprador no contestó: hace falta
        el código, la confirmación del comprador, evidencia verificada por Logística o tu decisión. Liberar = el saldo pasa a disponible; el pago sigue
        en Liquidaciones.
      </p>
      {(error || sinMigracion) && <Aviso tipo="alerta">Falta correr la migración 0037 en Supabase.{error ? ` (${error.message})` : ''}</Aviso>}

      {tab !== 'plazos' && !casos.filter((p) => tab === 'todas' || p.entrega!.estado === tab).length && (
        <Vacio icono={PackageCheck} titulo={tab === 'todas' ? 'No hay entregas para revisar' : `Nada en "${GRUPOS[tab]}"`} texto="Cuando un vendedor informe una entrega, aparece acá." />
      )}

      {ORDEN.filter((estado) => tab === 'todas' || tab === estado).map((estado) => {
        const lista = casos.filter((p) => p.entrega!.estado === estado);
        if (!lista.length) return null;
        return (
          <section key={estado}>
            <h2 className="mb-2 text-lg font-extrabold text-tinta">{GRUPOS[estado]} ({lista.length})</h2>
            <div className="space-y-3">
              {lista.map((p) => {
                const desde = p.entrega!.escalada_en ?? p.entrega!.respuesta_en ?? p.entrega!.informada_en;
                const vencido = estado !== 'revision' && estado !== 'informada' && desde && Date.now() - new Date(desde).getTime() > maxAdmin * 3600000;
                return (
                  <article key={p.id} id={`p-${p.id}`} className={`tarjeta scroll-mt-20 p-4 ${vencido ? 'ring-2 ring-error' : ''}`}>
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <p className="mr-auto font-extrabold">
                        Compra #{p.compra_numero} · {p.vendedor_alias} → {p.comprador_nombre}
                      </p>
                      {vencido && <span className="text-[12px] font-bold text-error">Pasó el tiempo máximo ({maxAdmin} h)</span>}
                      {desde && <span className="text-[12px] text-carbon-500">desde {fechaHora(desde)}</span>}
                    </div>
                    <p className="mt-1 text-[12px] text-carbon-500">{p.items.map((i) => `${i.titulo} (${i.talle})`).join(', ')}</p>
                    <BloqueEntrega pedido={p} firmados={firmados} sitio={sitioPublico()} admin />
                  </article>
                );
              })}
            </div>
          </section>
        );
      })}

      {tab === 'plazos' && (
      <section className="tarjeta p-5">
        <h2 className="text-lg font-extrabold text-tinta">Plazos y condiciones</h2>
        <form action={guardarAjustesEntrega} className="mt-3 space-y-4 text-sm">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {AJUSTES_ENTREGA.map((a) => (
              <label key={a.clave} className="block">
                <span className="font-bold">{a.nombre}</span>
                <span className="mt-1 flex items-center gap-2">
                  <input name={a.clave} defaultValue={valor(a.clave, a.defecto)} inputMode="numeric" className="campo h-10 w-24" />
                  <span className="text-carbon-500">{a.unidad}</span>
                </span>
              </label>
            ))}
          </div>
          <div className="space-y-2">
            {INTERRUPTORES_ENTREGA.map((i) => (
              <label key={i.clave} className="flex items-center gap-2">
                <input type="checkbox" name={i.clave} defaultChecked={valor(i.clave, i.defecto) !== 0} className="h-4 w-4 accent-violeta" />
                {i.nombre}
              </label>
            ))}
          </div>
          <p className="text-[12px] text-carbon-500">
            Los avisos se cuentan desde que el vendedor informa la entrega. Evidencia = archivo, ID del viaje o enlace. Elegible = identidad aprobada (si
            está tildado), esa cantidad de ventas entregadas, sin reclamos abiertos y sin suspensión. El reloj revisa los casos cada 5 minutos.
          </p>
          <button className="btn-primario h-11 px-5">Guardar</button>
        </form>
      </section>
      )}
    </div>
  );
}
