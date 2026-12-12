import { TrendingDown, TrendingUp } from 'lucide-react';
import { gs } from '@/lib/format';

type Periodo = {
  pedidos?: number;
  ventas?: number;
  compradores?: number;
  recurrentes?: number;
  pedidos_socios?: number;
  ventas_socios?: number;
  pedidos_club?: number;
  descuento_club?: number;
  envio_club?: number;
};
/** Resultado de public.club_estadisticas_tienda() (0045) */
export type EstadisticasClub = { desde: string; dias: number; antes: Periodo; despues: Periodo };

/** Mismo período antes y después de entrar al Club: ventas, pedidos, ticket, compradores y recurrentes */
export function AntesDespues({ s }: { s: EstadisticasClub }) {
  const n = (x: unknown) => Number(x) || 0;
  const a = s.antes ?? {};
  const d = s.despues ?? {};
  const ticket = (p: Periodo) => (n(p.pedidos) ? Math.round(n(p.ventas) / n(p.pedidos)) : 0);
  const filas: [string, number, number, (x: number) => string][] = [
    ['Ventas', n(a.ventas), n(d.ventas), gs],
    ['Pedidos', n(a.pedidos), n(d.pedidos), String],
    ['Ticket promedio', ticket(a), ticket(d), gs],
    ['Compradores', n(a.compradores), n(d.compradores), String],
    ['Compraron 2 veces o más', n(a.recurrentes), n(d.recurrentes), String],
    ['Ventas a socios del Club', n(a.ventas_socios), n(d.ventas_socios), gs],
  ];
  const dias = n(s.dias);
  return (
    <section className="tarjeta p-5">
      <h2 className="font-extrabold text-violeta">Antes y después del Club</h2>
      <p className="mb-3 text-[12px] text-carbon-500">
        Los {dias} {dias === 1 ? 'día' : 'días'} antes de entrar al Club ({new Date(s.desde).toLocaleDateString('es-PY')}) contra los {dias} {dias === 1 ? 'día' : 'días'} después.
        Ventas con pago aprobado, sin las canceladas.
      </p>
      <table className="w-full text-[13px]">
        <thead>
          <tr className="text-left text-[11px] uppercase text-carbon-500">
            <th className="py-1 font-semibold" />
            <th className="py-1 text-right font-semibold">Antes</th>
            <th className="py-1 text-right font-semibold">Después</th>
            <th className="w-16 py-1 text-right font-semibold">Cambio</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-carbon/5">
          {filas.map(([t, x, y, f]) => {
            const cambio = x > 0 ? Math.round(((y - x) / x) * 100) : null;
            return (
              <tr key={t}>
                <td className="py-1.5 text-carbon-500">{t}</td>
                <td className="whitespace-nowrap py-1.5 pl-2 text-right">{f(x)}</td>
                <td className="whitespace-nowrap py-1.5 pl-2 text-right font-bold text-violeta">{f(y)}</td>
                <td className={`py-1.5 text-right text-[12px] font-bold ${cambio === null ? 'text-carbon-300' : cambio >= 0 ? 'text-ok' : 'text-error'}`}>
                  {cambio === null ? (y > 0 ? 'nuevo' : '—') : (
                    <span className="inline-flex items-center gap-0.5">
                      {cambio >= 0 ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
                      {cambio > 0 ? '+' : ''}
                      {cambio}%
                    </span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="mt-3 text-[12px] text-carbon-500">
        Después de entrar: {n(d.pedidos_club)} {n(d.pedidos_club) === 1 ? 'pedido usó' : 'pedidos usaron'} un beneficio Club · diste {gs(n(d.descuento_club))} en descuentos y {gs(n(d.envio_club))} en envíos.
      </p>
    </section>
  );
}
