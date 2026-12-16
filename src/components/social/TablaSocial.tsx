import { gs } from '@/lib/format';

export type FilaSocial = { fuente: string; enlaces: number; clics: number; carritos: number; compras: number; monto_gs: number };

const NOMBRE: Record<string, string> = { instagram: 'Instagram', whatsapp: 'WhatsApp', facebook: 'Facebook', tiktok: 'TikTok', otro: 'Link / otras apps' };
const n = (x: unknown) => Number(x) || 0;

/** Números de Pasamanos Social (0075) por red: enlaces, clics, carritos, compras y monto vendido */
export function TablaSocial({ filas }: { filas: FilaSocial[] }) {
  if (!filas.length) return <p className="text-sm text-carbon-500">Todavía nadie compartió con enlace en este período. Tocá Compartir en tus productos o en tu tienda.</p>;
  const total = filas.reduce(
    (t, f) => ({ clics: t.clics + n(f.clics), carritos: t.carritos + n(f.carritos), compras: t.compras + n(f.compras), monto: t.monto + n(f.monto_gs) }),
    { clics: 0, carritos: 0, compras: 0, monto: 0 },
  );
  return (
    <div className="-mx-4 overflow-x-auto px-4">
      <table className="w-full min-w-[440px] text-[13px]">
        <thead>
          <tr className="text-left text-[11px] uppercase tracking-wide text-carbon-500">
            <th className="py-1.5 font-semibold">Red</th>
            <th className="py-1.5 text-right font-semibold">Clics</th>
            <th className="py-1.5 text-right font-semibold">Carritos</th>
            <th className="py-1.5 text-right font-semibold">Compras</th>
            <th className="py-1.5 text-right font-semibold">Vendido</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-carbon/5">
          {filas.map((f) => (
            <tr key={f.fuente}>
              <td className="py-2 font-bold text-tinta">{NOMBRE[f.fuente] ?? f.fuente}</td>
              <td className="py-2 text-right">{n(f.clics)}</td>
              <td className="py-2 text-right">{n(f.carritos)}</td>
              <td className="py-2 text-right">{n(f.compras)}</td>
              <td className="py-2 text-right font-semibold text-violeta">{gs(n(f.monto_gs))}</td>
            </tr>
          ))}
          <tr className="font-extrabold text-tinta">
            <td className="py-2">Total</td>
            <td className="py-2 text-right">{total.clics}</td>
            <td className="py-2 text-right">{total.carritos}</td>
            <td className="py-2 text-right">{total.compras}</td>
            <td className="py-2 text-right text-violeta">{gs(total.monto)}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}
