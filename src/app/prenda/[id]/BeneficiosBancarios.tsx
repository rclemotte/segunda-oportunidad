import Link from 'next/link';
import { Landmark } from 'lucide-react';
import { urlFoto } from '@/lib/storage';
import { type Beneficio, condicionesCortas, titularBeneficio } from '@/lib/financieras';

/** Beneficios de bancos y cooperativas que aplican a esta prenda (0053). Solo informa: no cambia el precio. */
export function BeneficiosBancarios({ beneficios }: { beneficios: Beneficio[] }) {
  if (!beneficios.length) return null;
  return (
    <div className="space-y-2 rounded-2xl border border-violeta/15 px-4 py-3">
      <p className="flex items-center gap-2 text-[13px] font-extrabold text-violeta">
        <Landmark className="h-4 w-4" /> Beneficios bancarios
      </p>
      <ul className="space-y-2">
        {beneficios.map((b) => {
          const cond = condicionesCortas(b);
          return (
            <li key={b.id} className="flex items-start gap-2.5 text-[13px]">
              {b.logo_path ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={urlFoto(b.logo_path)} alt="" className="mt-0.5 h-6 w-6 shrink-0 rounded object-contain" />
              ) : (
                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded bg-lavanda text-[10px] font-extrabold text-violeta">
                  {b.entidad.slice(0, 2).toUpperCase()}
                </span>
              )}
              <span>
                <b>{titularBeneficio(b)}</b> con {b.entidad}
                {b.acumula_club ? ' · acumulable con el Club' : ''}
                {cond.length > 0 && <span className="block text-[12px] text-carbon-500">{cond.join(' · ')}</span>}
              </span>
            </li>
          );
        })}
      </ul>
      <Link href="/beneficios" className="text-[12px] font-bold text-violeta underline">Ver condiciones y todos los beneficios</Link>
    </div>
  );
}
