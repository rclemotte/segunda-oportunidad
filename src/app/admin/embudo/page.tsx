import Link from 'next/link';
import { requerirAdmin } from '@/lib/sesion';
import { Aviso } from '@/components/ui/Aviso';

export const dynamic = 'force-dynamic';

const PERIODOS = [1, 7, 14, 30] as const;

const PASOS = [
  { k: 'visita', label: 'Entraron a la web', corto: 'Visitas' },
  { k: 'ficha', label: 'Abrieron una prenda', corto: 'Fichas' },
  { k: 'carrito', label: 'Agregaron al carrito', corto: 'Carrito' },
  { k: 'checkout', label: 'Tocaron "Continuar a la entrega"', corto: 'Checkout' },
  { k: 'formulario', label: 'Llegaron al formulario de pago (con cuenta)', corto: 'Formulario' },
  { k: 'compra', label: 'Enviaron la compra con comprobante', corto: 'Compras' },
  { k: 'aprobada', label: 'Pago aprobado', corto: 'Aprobadas' },
] as const;
type Clave = (typeof PASOS)[number]['k'];
type Fila = Record<Clave, number> & { dia: string };
type Embudo = { desde: string | null; dias: Fila[]; totales: Record<Clave, number> };

/** Qué suele explicar la caída entre un paso y el siguiente */
const PISTAS: Partial<Record<Clave, string>> = {
  ficha: 'Entran pero no abren prendas: poca variedad, fotos o precios del inicio y del catálogo.',
  carrito: 'Ven prendas pero no las agregan: precio, talle, estado o confianza en el vendedor.',
  checkout: 'Agregan pero no siguen: están comparando, o el carrito no muestra bien el total y el envío.',
  formulario: 'Quieren pagar pero no llegan al formulario: el registro obligatorio o el contrato los frena.',
  compra: 'Llegan al pago y abandonan: costo de envío, transferencia o subir el comprobante.',
  aprobada: 'Compras sin aprobar: comprobantes que faltan revisar o que se rechazaron.',
};

const n = (x: unknown) => Number(x) || 0;
const mil = (x: number) => x.toLocaleString('es-PY').replace(/,/g, '.');
const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : null);
const DIAS_SEMANA = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
function fecha(iso: string) {
  const [a, m, d] = iso.split('-').map(Number);
  const f = new Date(Date.UTC(a, m - 1, d));
  return `${DIAS_SEMANA[f.getUTCDay()]} ${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}`;
}

/** Admin → Hoy → Embudo de compra (0082): en qué paso se pierde la gente */
export default async function EmbudoAdmin({ searchParams }: { searchParams: { dias?: string } }) {
  const { supabase } = await requerirAdmin();
  const dias = PERIODOS.find((p) => String(p) === searchParams.dias) ?? 7;
  const { data, error } = await supabase.rpc('admin_embudo', { p_dias: dias });
  if (error) return <Aviso tipo="alerta">Falta correr la migración 0082 en Supabase. ({error.message})</Aviso>;

  const e = data as Embudo;
  const t = e.totales ?? ({} as Record<Clave, number>);
  const tope = Math.max(1, n(t.visita));

  // El paso con la mayor caída (entre pasos con al menos 5 personas antes)
  let peor: { k: Clave; perdida: number } | null = null;
  PASOS.forEach((p, i) => {
    if (i === 0) return;
    const antes = n(t[PASOS[i - 1].k]);
    if (antes < 5) return;
    const perdida = 100 - (pct(n(t[p.k]), antes) ?? 0);
    if (!peor || perdida > peor.perdida) peor = { k: p.k, perdida };
  });
  const peorPaso = peor as { k: Clave; perdida: number } | null;

  return (
    <div className="space-y-6">
      <nav className="flex flex-wrap gap-2">
        {PERIODOS.map((p) => (
          <Link key={p} href={`/admin/embudo?dias=${p}`} className={`chip ${p === dias ? 'chip-activo' : ''}`}>
            {p === 1 ? 'Hoy' : `Últimos ${p} días`}
          </Link>
        ))}
      </nav>

      {!e.desde && (
        <Aviso tipo="info">
          Todavía no hay datos: el embudo empieza a contar desde que se publica esta versión. En una semana ya se ve dónde se pierde la gente.
        </Aviso>
      )}

      <section className="tarjeta space-y-4 p-5">
        <div>
          <h2 className="text-lg font-extrabold text-tinta">Embudo de compra</h2>
          <p className="text-sm text-carbon-500">Personas distintas que llegaron a cada paso en el período, y cuántas se perdieron respecto del paso anterior.</p>
        </div>
        <ol className="space-y-3">
          {PASOS.map((p, i) => {
            const v = n(t[p.k]);
            const antes = i > 0 ? n(t[PASOS[i - 1].k]) : null;
            const sigue = antes !== null ? pct(v, antes) : null;
            const esPeor = peorPaso?.k === p.k;
            return (
              <li key={p.k}>
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="font-semibold text-tinta">
                    {i + 1}. {p.label}
                  </span>
                  <span className="shrink-0 tabular-nums">
                    <b className="text-base">{mil(v)}</b>
                    {sigue !== null && (
                      <span className={esPeor ? 'font-bold text-error' : 'text-carbon-500'}>
                        {' '}
                        · sigue {sigue}% · se pierde {100 - sigue}%
                      </span>
                    )}
                  </span>
                </div>
                <div className="mt-1 h-3 overflow-hidden rounded-full bg-carbon/5">
                  <div className={esPeor ? 'h-full bg-error' : 'h-full bg-violeta'} style={{ width: `${Math.max(v > 0 ? 1 : 0, (v / tope) * 100)}%` }} />
                </div>
              </li>
            );
          })}
        </ol>
        {peorPaso && PISTAS[peorPaso.k] && (
          <Aviso tipo="alerta">
            <b>Donde más se pierde: {PASOS.find((p) => p.k === peorPaso.k)!.corto.toLowerCase()} ({peorPaso.perdida}%).</b> {PISTAS[peorPaso.k]}
          </Aviso>
        )}
      </section>

      <section className="tarjeta space-y-3 p-5">
        <h2 className="text-lg font-extrabold text-tinta">Día por día</h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="text-left text-[12px] text-carbon-500">
                <th className="py-1 font-semibold">Día</th>
                {PASOS.map((p) => (
                  <th key={p.k} className="py-1 text-right font-semibold">
                    {p.corto}
                  </th>
                ))}
                <th className="py-1 text-right font-semibold">Visita → compra</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-carbon/5">
              {(e.dias ?? []).map((f) => {
                const conv = pct(n(f.compra), n(f.visita));
                return (
                  <tr key={f.dia}>
                    <td className="py-2 font-semibold capitalize">{fecha(f.dia)}</td>
                    {PASOS.map((p) => (
                      <td key={p.k} className="py-2 text-right tabular-nums">
                        {n(f[p.k]) || '·'}
                      </td>
                    ))}
                    <td className="py-2 text-right tabular-nums text-carbon-500">{conv !== null ? `${conv}%` : '·'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="text-[12px] text-carbon-500">
          Hora de Paraguay. Cada persona cuenta una vez por paso y por día (en el total del período, una sola vez). Se identifica al navegador con un número al
          azar, sin datos personales; si alguien entra desde el celular y la computadora cuenta como dos. No cuenta a admins ni a Logística. Compras y pagos
          aprobados salen de las compras reales. De dónde viene la gente (Instagram, WhatsApp, Google) sigue en Vercel → Analytics.
        </p>
      </section>
    </div>
  );
}
