import { fecha } from '@/lib/format';
import { ESTADOS_DOC, diasParaVencer, type DocLogistica, type DocRequerido } from '@/lib/enviosPropios';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { BotonAccion } from '../Boton';
import { revisarDocumento } from './actions';

/** Lista de documentos para revisar: ver archivos, aprobar o rechazar. */
export function DocumentosAdmin({ reqs, docs, urls }: { reqs: DocRequerido[]; docs: DocLogistica[]; urls: Record<string, string> }) {
  const visibles = docs.filter((d) => d.estado !== 'reemplazado').sort((a, b) => b.creado_en.localeCompare(a.creado_en));
  const nombre = (d: DocLogistica) => reqs.find((r) => r.dueno === d.dueno && r.tipo === d.tipo)?.nombre ?? d.tipo;
  const faltan = reqs.filter((r) => r.obligatorio && !visibles.some((d) => d.tipo === r.tipo));
  return (
    <ul className="space-y-1.5 text-[13px]">
      {visibles.map((d) => {
        const dias = diasParaVencer(d.vence);
        return (
          <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-carbon/[0.03] px-3 py-2">
            <span>
              <b>{nombre(d)}</b>
              {d.numero && ` · N° ${d.numero}`}
              {d.vence && <span className={dias != null && dias < 15 ? 'font-semibold text-error' : 'text-carbon-500'}> · vence {fecha(d.vence)}</span>}
              {' · '}
              {d.archivos.map((a, i) => (
                urls[a] ? <a key={a} href={urls[a]} target="_blank" rel="noreferrer" className="font-bold text-violeta underline">ver {d.archivos.length > 1 ? i + 1 : ''}</a> : null
              )).reduce<React.ReactNode[]>((acc, x, i) => (i ? [...acc, ' ', x] : [x]), [])}
              {d.motivo && <span className="text-error"> · {d.motivo}</span>}
            </span>
            <span className="flex items-center gap-1.5">
              <Etiqueta tono={ESTADOS_DOC[d.estado].tono}>{ESTADOS_DOC[d.estado].nombre}</Etiqueta>
              {d.estado === 'pendiente' && (
                <>
                  <BotonAccion accion={revisarDocumento} args={[d.id, 'aprobado']} texto="Aprobar" clase="btn-acento h-8 px-3 text-[12px]" />
                  <BotonAccion accion={revisarDocumento} args={[d.id, 'rechazado']} texto="Rechazar" clase="btn-secundario h-8 px-3 text-[12px]" pedirTexto="¿Por qué lo rechazás? (lo ve el usuario)" />
                </>
              )}
            </span>
          </li>
        );
      })}
      {faltan.map((r) => (
        <li key={r.tipo} className="rounded-xl bg-alerta-bg px-3 py-2 text-alerta">Falta: {r.nombre}</li>
      ))}
    </ul>
  );
}

/** URLs firmadas (10 min) de los archivos privados. */
export async function urlsFirmadas(
  supabase: { storage: { from: (b: string) => { createSignedUrls: (p: string[], s: number) => Promise<{ data: { path: string | null; signedUrl: string }[] | null }> } } },
  docs: DocLogistica[],
) {
  const rutas = docs.filter((d) => d.estado !== 'reemplazado').flatMap((d) => d.archivos);
  const urls: Record<string, string> = {};
  if (!rutas.length) return urls;
  const { data } = await supabase.storage.from('documentos').createSignedUrls(rutas, 600);
  for (const f of data ?? []) if (f.path) urls[f.path] = f.signedUrl;
  return urls;
}
