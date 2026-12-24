import { gs } from '@/lib/format';

/** Barra de magnitud: el número siempre va escrito al lado */
export function Barra({ parte, negativa }: { parte: number; negativa?: boolean }) {
  return <span className="mt-1 block h-2 rounded bg-lila" aria-hidden><span className={`block h-2 rounded ${negativa ? 'bg-error' : 'bg-violeta'}`} style={{ width: `${Math.max(parte > 0 ? 1.5 : 0, parte * 100)}%` }} /></span>;
}

/** Partes de un total, de mayor a menor, con su monto y porcentaje */
export function Desglose({ titulo, total, filas, vacio }: { titulo: string; total: number; filas: [string, number][]; vacio: string }) {
  return (
    <section className="mt-5">
      <h2 className="mb-2 text-[16px] font-extrabold text-tinta">{titulo}</h2>
      {filas.length ? (
        <ul className="tarjeta space-y-3 p-4">
          {filas.map(([t, n]) => (
            <li key={t}>
              <div className="flex justify-between gap-2 text-[13px]"><span className="min-w-0 text-carbon-500">{t}</span><span className="whitespace-nowrap"><b className="text-tinta">{gs(n)}</b> <span className="text-carbon-500">{Math.round((n / Math.max(1, total)) * 100)}%</span></span></div>
              <Barra parte={n / Math.max(1, filas[0][1])} />
            </li>
          ))}
        </ul>
      ) : <p className="tarjeta p-4 text-[13px] text-carbon-500">{vacio}</p>}
    </section>
  );
}
