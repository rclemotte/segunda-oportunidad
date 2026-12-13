import Link from 'next/link';
import { requerirAdmin } from '@/lib/sesion';
import { fechaHora, gs } from '@/lib/format';
import { Aviso } from '@/components/ui/Aviso';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { ESTADOS_PAGO, MEDIOS_PAGO } from '@/lib/pagos/estados';

export const dynamic = 'force-dynamic';

type Pago = {
  id: string; numero: number; origen: string; medio: string; pasarela: string; cuotas: number; monto_gs: number; reembolsado_gs: number;
  estado: string; creado_en: string; bloqueo_motivo: string | null;
  compras: { numero: number } | null; pedidos_lote: { numero: number } | null; entidades_financieras: { nombre: string } | null;
};

/** Admin → Entidades financieras → Cobros (0057): cada cobro con el estado de su dinero */
export default async function Cobros({ searchParams }: { searchParams: { estado?: string } }) {
  const { supabase } = await requerirAdmin();
  let q = supabase
    .from('pagos')
    .select('id, numero, origen, medio, pasarela, cuotas, monto_gs, reembolsado_gs, estado, creado_en, bloqueo_motivo, compras(numero), pedidos_lote(numero), entidades_financieras(nombre)')
    .order('creado_en', { ascending: false })
    .limit(200);
  if (searchParams.estado) q = q.eq('estado', searchParams.estado);
  const { data, error } = await q;
  if (error) return <Aviso tipo="alerta">Falta correr la migración 0057 en Supabase. ({error.message})</Aviso>;
  const pagos = (data ?? []) as unknown as Pago[];

  return (
    <div className="space-y-4">
      <p className="max-w-3xl text-sm text-carbon-500">
        Cada cobro con el estado de su dinero. Una autorización de tarjeta no es plata disponible: la plata de una venta se libera para liquidar solo
        cuando el cobro está acreditado. Las transferencias quedan conciliadas al aprobar el comprobante.
      </p>
      <div className="flex flex-wrap gap-1.5 text-sm">
        <Link href="/admin/financieras/cobros" className={`chip ${!searchParams.estado ? 'chip-activo' : ''}`}>Todos</Link>
        {Object.entries(ESTADOS_PAGO).map(([k, v]) => (
          <Link key={k} href={`/admin/financieras/cobros?estado=${k}`} className={`chip ${searchParams.estado === k ? 'chip-activo' : ''}`}>{v.nombre}</Link>
        ))}
      </div>
      {!pagos.length ? (
        <div className="tarjeta p-6 text-sm text-carbon-500">No hay cobros {searchParams.estado ? 'en este estado' : 'todavía'}.</div>
      ) : (
        <div className="tarjeta overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="text-left text-[12px] text-carbon-500">
              <tr><th className="p-3">Cobro</th><th>Fecha</th><th>Operación</th><th>Medio</th><th className="pr-6 text-right">Monto</th><th>Estado</th></tr>
            </thead>
            <tbody>
              {pagos.map((p) => {
                const e = ESTADOS_PAGO[p.estado] ?? ESTADOS_PAGO.iniciado;
                return (
                  <tr key={p.id} className="border-t border-carbon/5">
                    <td className="p-3"><Link href={`/admin/financieras/cobros/${p.id}`} className="font-bold text-violeta hover:underline">#{p.numero}</Link></td>
                    <td>{fechaHora(p.creado_en)}</td>
                    <td>{p.origen === 'compra' ? `Compra #${p.compras?.numero ?? '—'}` : `Lote · pedido #${p.pedidos_lote?.numero ?? '—'}`}</td>
                    <td>
                      {MEDIOS_PAGO[p.medio] ?? p.medio}
                      {p.cuotas > 1 ? ` · ${p.cuotas} cuotas` : ''}
                      {p.entidades_financieras ? <span className="block text-[12px] text-carbon-500">{p.entidades_financieras.nombre}</span> : null}
                    </td>
                    <td className="pr-6 text-right font-bold">
                      {gs(p.monto_gs)}
                      {p.reembolsado_gs > 0 && <span className="block text-[12px] font-normal text-error">−{gs(p.reembolsado_gs)} devuelto</span>}
                    </td>
                    <td><Etiqueta tono={e.tono}>{e.nombre}</Etiqueta></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
