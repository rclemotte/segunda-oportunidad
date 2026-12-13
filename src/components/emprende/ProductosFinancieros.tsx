import { ExternalLink, Landmark } from 'lucide-react';
import { fecha } from '@/lib/format';
import { urlFoto } from '@/lib/storage';
import { TIPOS_PRODUCTO, TIPOS_ENTIDAD, type ProductoFinanciero } from '@/lib/financieras';

/** Productos de las entidades (0056): cuentas, tarjetas, créditos… con enlace oficial. Pasamanos solo deriva. */
export function ProductosFinancieros({ productos, origen, vacio }: { productos: ProductoFinanciero[]; origen: string; vacio?: string }) {
  if (!productos.length) return vacio ? <p className="text-sm text-carbon-500">{vacio}</p> : null;
  return (
    <div className="space-y-3">
      <div className="grid gap-3 md:grid-cols-2">
        {productos.map((p) => (
          <article key={p.id} className="tarjeta flex flex-col gap-3 p-4">
            <div className="flex items-center gap-3">
              {p.logo_path ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={urlFoto(p.logo_path)} alt="" className="h-10 w-10 rounded-xl object-contain" />
              ) : (
                <span className="grid h-10 w-10 place-items-center rounded-xl bg-lavanda text-violeta"><Landmark className="h-5 w-5" /></span>
              )}
              <div className="min-w-0">
                <p className="text-[12px] font-bold text-carbon-500">{p.entidad} · {TIPOS_ENTIDAD[p.entidad_tipo] ?? ''}</p>
                <h3 className="font-extrabold leading-tight text-violeta">{p.titulo}</h3>
              </div>
            </div>
            <p className="text-[12px] font-bold uppercase tracking-wide text-violeta-600">{TIPOS_PRODUCTO[p.tipo]?.nombre ?? p.tipo}</p>
            {p.descripcion && <p className="whitespace-pre-line text-sm">{p.descripcion}</p>}
            {p.requisitos && <p className="whitespace-pre-line text-[12px] text-carbon-500"><b>Requisitos:</b> {p.requisitos}</p>}
            {p.hasta && <p className="text-[12px] text-carbon-500">Hasta el {fecha(p.hasta)}</p>}
            <a
              href={`/ir/financiera/${p.id}?o=${origen}`}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-secundario mt-auto h-10 justify-center text-sm"
            >
              {TIPOS_PRODUCTO[p.tipo]?.texto ?? 'Ir a la entidad'} en {p.entidad} <ExternalLink className="h-4 w-4" />
            </a>
          </article>
        ))}
      </div>
      <p className="text-[12px] text-carbon-500">
        Te llevamos a la página oficial de cada entidad. La solicitud, la evaluación y la aprobación las hace la entidad: Pasamanos no presta dinero, no
        evalúa tu crédito ni garantiza que te aprueben.
      </p>
    </div>
  );
}
