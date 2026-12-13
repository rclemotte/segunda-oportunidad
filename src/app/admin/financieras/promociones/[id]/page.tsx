import { notFound } from 'next/navigation';
import { requerirAdmin } from '@/lib/sesion';
import { fechaHora } from '@/lib/format';
import { FormPromo, type PromoForm } from '../FormPromo';
import { cargarOpciones } from '../opciones';
import { estadoAdhesion } from '../../actions';

export const dynamic = 'force-dynamic';

type Adhesion = { vendedor_id: string; estado: string; adherida_en: string; vendedores: { alias: string } | null };
const ESTADO: Record<string, string> = { adherida: 'Sumada', retirada: 'Se retiró', excluida: 'Excluida por Pasamanos' };

export default async function EditarPromo({ params }: { params: { id: string } }) {
  const { supabase } = await requerirAdmin();
  const [{ data }, { entidades, tiendas }, { data: adh }] = await Promise.all([
    supabase.from('promociones_bancarias').select('*').eq('id', params.id).maybeSingle(),
    cargarOpciones(supabase),
    supabase.from('promo_bancaria_tiendas').select('vendedor_id, estado, adherida_en, vendedores(alias)').eq('promo_id', params.id).order('adherida_en'),
  ]);
  if (!data) notFound();
  const promo = data as PromoForm;
  const adhesiones = (adh ?? []) as unknown as Adhesion[];
  return (
    <div className="space-y-5">
      {promo.abierta_tiendas && (
        <section className="tarjeta max-w-4xl space-y-2 p-5">
          <h2 className="font-extrabold text-violeta">Tiendas en esta campaña</h2>
          {!adhesiones.length ? (
            <p className="text-sm text-carbon-500">Todavía no se sumó ninguna tienda. Mientras no haya tiendas sumadas, la promoción no aparece al público.</p>
          ) : (
            <ul className="divide-y divide-carbon/5 text-sm">
              {adhesiones.map((a) => (
                <li key={a.vendedor_id} className="flex items-center justify-between gap-3 py-2">
                  <span>
                    <b>{a.vendedores?.alias ?? 'Tienda'}</b> · {ESTADO[a.estado]} · {fechaHora(a.adherida_en)}
                  </span>
                  {a.estado !== 'retirada' && (
                    <form action={estadoAdhesion}>
                      <input type="hidden" name="promo" value={params.id} />
                      <input type="hidden" name="vendedor" value={a.vendedor_id} />
                      <input type="hidden" name="estado" value={a.estado === 'excluida' ? 'retirada' : 'excluida'} />
                      <button className="chip">{a.estado === 'excluida' ? 'Permitir que vuelva' : 'Excluir'}</button>
                    </form>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      <FormPromo inicial={promo} entidades={entidades} tiendas={tiendas} />
    </div>
  );
}
