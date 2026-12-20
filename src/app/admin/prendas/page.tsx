import Link from 'next/link';
import { requerirAdmin } from '@/lib/sesion';
import { gs, haceCuanto } from '@/lib/format';
import { nombreOrigen } from '@/lib/catalogo';
import { urlFoto } from '@/lib/storage';
import { Aviso } from '@/components/ui/Aviso';
import { BotonAccion } from '../Boton';
import { aprobarFotosPrenda, retirarPrenda } from '../actions';
import { RechazarPrenda } from './RechazarPrenda';

export default async function PrendasAdmin({ searchParams }: { searchParams: { q?: string; editada?: string; tab?: string } }) {
  const { supabase } = await requerirAdmin();
  // Buscar por título o marca (incluye pausadas y vencidas, para poder corregirlas)
  const q = (searchParams.q ?? '').trim().replace(/[%,()]/g, ' ').slice(0, 60);
  // Con una búsqueda se abre directo "Publicadas"
  const tab = searchParams.tab === 'publicadas' || q ? 'publicadas' : 'revisar';
  let consulta = supabase.from('catalogo').select('*');
  consulta = q
    ? consulta.in('estado', ['activa', 'pausada', 'vencida', 'en_revision']).or(`titulo.ilike.%${q}%,marca.ilike.%${q}%`)
    : consulta.eq('estado', 'activa');
  const [{ data: prendas }, { data: aRevisar }] = await Promise.all([
    consulta.order('publicada_en', { ascending: false }).limit(60),
    supabase
      .from('prendas')
      .select('id, titulo, fotos, precio_gs, origen, publicada_en, moderacion_motivo')
      .eq('moderacion', 'revisar')
      .in('estado', ['activa', 'pausada'])
      .order('publicada_en', { ascending: true })
      .limit(100),
  ]);

  return (
    <div className="space-y-8">
      {searchParams.editada && <Aviso tipo="ok">Listo, se guardaron los cambios de la publicación.</Aviso>}
      {tab === 'revisar' && (
      <section>
        <h2 className="mb-1 text-lg font-extrabold text-tinta">A revisar ({aRevisar?.length ?? 0})</h2>
        <p className="mb-3 text-sm text-carbon-500">
          La revisión automática marcó alguna foto como dudosa (posible desnudo o algo que no parece ropa, calzado ni accesorio). No se ven en el catálogo hasta
          que las apruebes. Mirá todas las fotos antes de aprobar. Con <b>Rechazar</b> elegís el motivo (por ejemplo, varias prendas en una publicación) y el vendedor recibe la explicación.
        </p>
        {aRevisar?.length ? (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {aRevisar.map((p) => (
              <li key={p.id} className="tarjeta space-y-2 p-3 text-sm">
                <div className="flex gap-1.5 overflow-x-auto">
                  {(p.fotos as string[]).map((f) => (
                    <a key={f} href={urlFoto(f)} target="_blank" rel="noreferrer" className="h-24 w-20 shrink-0 overflow-hidden rounded-xl bg-lavanda">
                      <img src={urlFoto(f)} alt="" className="h-full w-full object-cover" />
                    </a>
                  ))}
                </div>
                <p className="truncate font-bold">{p.titulo}</p>
                <p className="text-carbon-500">
                  {nombreOrigen(p.origen)} · {gs(p.precio_gs)} · {haceCuanto(p.publicada_en)}
                </p>
                {p.moderacion_motivo && <p className="text-[12px] font-semibold text-alerta">{p.moderacion_motivo}</p>}
                <div className="flex flex-wrap gap-2">
                  <Link href={`/admin/prendas/${p.id}`} className="btn-secundario h-8 px-3 text-[13px]">Editar</Link>
                  <BotonAccion accion={aprobarFotosPrenda} args={[p.id]} texto="Aprobar" clase="btn-primario h-8 px-3 text-[13px]" />
                  <RechazarPrenda id={p.id} titulo={p.titulo} />
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-carbon-500">No hay publicaciones esperando revisión.</p>
        )}
      </section>
      )}

      {tab === 'publicadas' && (
      <section>
        <h2 className="mb-1 text-lg font-extrabold text-tinta">{q ? `Resultados para "${q}"` : 'Publicadas'}</h2>
        <p className="mb-3 text-sm text-carbon-500">
          Las fotos se revisan solas al subirlas (desnudos y fotos que no son prendas). Retirá las que igual no cumplan las reglas: fotos de internet, réplicas, ropa
          interior usada, datos de contacto. Con <b>Editar</b> podés corregir título, fotos, precio, tipo, talle, estado y demás datos de cualquier publicación.
        </p>
        <form className="mb-4 flex gap-2" action="/admin/prendas">
          <input type="hidden" name="tab" value="publicadas" />
          <input name="q" defaultValue={q} className="campo flex-1" placeholder="Buscar por título o marca" />
          <button className="btn-primario h-12 px-4">Buscar</button>
          {q && <Link href="/admin/prendas?tab=publicadas" className="btn-secundario h-12 px-4">Limpiar</Link>}
        </form>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {(prendas ?? []).map((p) => (
            <li key={p.id} className="tarjeta flex gap-3 p-3 text-sm">
              <Link href={`/prenda/${p.id}`} className="h-24 w-20 shrink-0 overflow-hidden rounded-xl">
                <img src={urlFoto(p.fotos[0])} alt="" className="h-full w-full object-cover" />
              </Link>
              <div className="min-w-0 flex-1">
                <p className="truncate font-bold">{p.titulo}</p>
                <p className="text-carbon-500">{p.vendedor_alias ?? 'Tienda sin suscripción'} · {gs(p.precio_gs)}</p>
                <p className="text-[12px] text-carbon-500">{nombreOrigen(p.origen)} · {haceCuanto(p.publicada_en)}{p.estado !== 'activa' ? ` · ${p.estado.replace('_', ' ')}` : ''}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Link href={`/admin/prendas/${p.id}`} className="btn-secundario h-8 px-3 text-[13px]">Editar</Link>
                  <BotonAccion accion={retirarPrenda} args={[p.id]} texto="Retirar" clase="btn-secundario h-8 px-3 text-[13px]" confirmar="¿Retirar esta prenda del catálogo sin avisar al vendedor?" />
                  {['activa', 'pausada', 'vencida', 'en_revision'].includes(p.estado) && <RechazarPrenda id={p.id} titulo={p.titulo} />}
                </div>
              </div>
            </li>
          ))}
        </ul>
      </section>
      )}
    </div>
  );
}
