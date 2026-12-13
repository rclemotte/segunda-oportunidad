import { notFound } from 'next/navigation';
import { requerirAdmin } from '@/lib/sesion';
import { fechaHora } from '@/lib/format';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { FormProducto, type ProductoForm } from '../FormProducto';
import { estadoDerivacion } from '../../actions';

export const dynamic = 'force-dynamic';

type Derivacion = { id: number; origen: string; estado: string; creado_en: string; perfiles: { nombre: string | null } | null };
const ORIGEN: Record<string, string> = { beneficios: 'Beneficios', emprende: 'Emprende', proveedor: 'Proveedor', mayoristas: 'Mayoristas', otro: 'Otro' };

export default async function EditarProducto({ params }: { params: { id: string } }) {
  const { supabase } = await requerirAdmin();
  const [{ data }, { data: ents }, { data: der }] = await Promise.all([
    supabase.from('productos_financieros').select('*').eq('id', params.id).maybeSingle(),
    supabase.from('entidades_financieras').select('id, nombre').order('nombre'),
    supabase.from('derivaciones_financieras').select('id, origen, estado, creado_en, perfiles(nombre)').eq('producto_id', params.id).order('creado_en', { ascending: false }).limit(100),
  ]);
  if (!data) notFound();
  const derivaciones = (der ?? []) as unknown as Derivacion[];
  return (
    <div className="space-y-5">
      <FormProducto entidades={(ents ?? []) as { id: string; nombre: string }[]} inicial={data as ProductoForm} />
      <section className="tarjeta max-w-3xl space-y-2 p-5">
        <h2 className="font-extrabold text-violeta">Derivaciones (últimas 100)</h2>
        <p className="text-[12px] text-carbon-500">
          Cada vez que alguien toca el botón para ir a la entidad. Cuando la entidad te informe qué clientes se concretaron (por el número PM…), marcalos
          como confirmados.
        </p>
        {!derivaciones.length ? (
          <p className="text-sm text-carbon-500">Todavía nadie fue a la entidad desde Pasamanos.</p>
        ) : (
          <ul className="divide-y divide-carbon/5 text-sm">
            {derivaciones.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>
                  <b>PM{d.id}</b> · {fechaHora(d.creado_en)} · desde {ORIGEN[d.origen] ?? d.origen} · {d.perfiles?.nombre ?? 'sin cuenta'}
                  {d.estado === 'confirmado' && <> · <Etiqueta tono="ok">Confirmado</Etiqueta></>}
                  {d.estado === 'rechazado' && <> · <Etiqueta tono="error">No se concretó</Etiqueta></>}
                </span>
                <span className="flex gap-1.5">
                  {d.estado !== 'confirmado' && (
                    <form action={estadoDerivacion}>
                      <input type="hidden" name="id" value={d.id} />
                      <input type="hidden" name="estado" value="confirmado" />
                      <button className="chip">Confirmar</button>
                    </form>
                  )}
                  {d.estado === 'derivado' && (
                    <form action={estadoDerivacion}>
                      <input type="hidden" name="id" value={d.id} />
                      <input type="hidden" name="estado" value="rechazado" />
                      <button className="chip">No se concretó</button>
                    </form>
                  )}
                  {d.estado !== 'derivado' && (
                    <form action={estadoDerivacion}>
                      <input type="hidden" name="id" value={d.id} />
                      <input type="hidden" name="estado" value="derivado" />
                      <button className="chip">Deshacer</button>
                    </form>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
