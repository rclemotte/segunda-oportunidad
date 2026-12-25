import Link from 'next/link';
import { AlertTriangle } from 'lucide-react';
import { crearClienteServidor } from '@/lib/supabase/server';

// Pedidos que no avanzan (migración 0094). Los mismos que avisa el cron "pedidos trabados".
type Trabado = { pedido_id: string; compra_id: string; numero: number; estado: string; horas: number; items: string; avisos: number };

const QUE: Record<string, string> = {
  pago_en_revision: 'Pago sin validar',
  coordinar_vendedor: 'Coordinar con el vendedor',
  coordinar_comprador: 'Coordinar con el comprador',
  generar_envio: 'Generar el envío',
  en_camino: 'En camino sin entregar',
};

export async function PedidosTrabados() {
  const supabase = crearClienteServidor();
  const { data, error } = await supabase.rpc('admin_pedidos_trabados');
  const lista = (error ? [] : (data ?? [])) as Trabado[];
  if (!lista.length) return null;
  return (
    <section className="tarjeta mb-4 border-2 border-amber-300 p-4">
      <h2 className="flex items-center gap-2 font-extrabold text-tinta">
        <AlertTriangle className="h-5 w-5 text-amber-500" /> Pedidos que no avanzan ({lista.length})
      </h2>
      <ul className="mt-2 divide-y divide-carbon/5">
        {lista.map((t) => (
          <li key={t.pedido_id}>
            <Link
              href={t.estado === 'pago_en_revision' ? '/admin/pagos' : `/admin/pedidos?ver=todos`}
              className="flex flex-wrap items-baseline justify-between gap-2 py-2 text-sm hover:text-violeta"
            >
              <span>
                <b>#{t.numero}</b> · {QUE[t.estado] ?? t.estado} · <span className="text-carbon-500">{t.items}</span>
              </span>
              <span className="text-[12px] font-bold text-amber-600">{t.horas} h</span>
            </Link>
          </li>
        ))}
      </ul>
      <p className="mt-1 text-[11px] text-carbon-500">Les llega un aviso por campanita y email a los administradores; se repite cada 24 h (hasta 3 veces).</p>
    </section>
  );
}
