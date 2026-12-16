import Link from 'next/link';
import { requerirAdmin } from '@/lib/sesion';
import { Aviso } from '@/components/ui/Aviso';
import { Kpi } from '@/components/ui/Kpi';
import { urlFoto } from '@/lib/storage';
import { nombreCategoriaHistoria } from '@/lib/historias';
import { AccionesHistoria } from './Acciones';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Historias de tiendas' };

type Fila = {
  id: string;
  vendedor_id: string;
  foto: string;
  texto: string | null;
  categoria: string;
  prendas: string[];
  estado: string;
  destacada: boolean;
  creado_en: string;
  vence_en: string;
};
type Numeros = { historia_id: string; vistas: number; productos: number; comprar: number; tienda: number };

const VISTAS = [
  { v: 'activas', label: 'En el aire' },
  { v: 'ocultas', label: 'Ocultas' },
  { v: 'todas', label: 'Últimos 30 días' },
] as const;

const mil = (x: number) => x.toLocaleString('es-PY').replace(/,/g, '.');

/** Admin → Marketing → Historias (0072): moderar, destacar y ver los números de las historias de tiendas */
export default async function HistoriasAdmin({ searchParams }: { searchParams: { ver?: string } }) {
  const { supabase } = await requerirAdmin();
  const ver = VISTAS.find((x) => x.v === searchParams.ver)?.v ?? 'activas';
  const ahora = new Date().toISOString();
  let q = supabase
    .from('tienda_historias')
    .select('id, vendedor_id, foto, texto, categoria, prendas, estado, destacada, creado_en, vence_en')
    .gt('creado_en', new Date(Date.now() - 30 * 86400000).toISOString());
  if (ver === 'activas') q = q.eq('estado', 'publicada').gt('vence_en', ahora);
  if (ver === 'ocultas') q = q.eq('estado', 'oculta');
  const { data, error } = await q.order('creado_en', { ascending: false }).limit(200);
  if (error) return <Aviso tipo="alerta">Falta correr la migración 0072 en Supabase. ({error.message})</Aviso>;
  const filas = (data ?? []) as Fila[];

  const vendedores = Array.from(new Set(filas.map((f) => f.vendedor_id)));
  const [{ data: nums }, { data: vs }] = await Promise.all([
    filas.length ? supabase.rpc('historias_numeros', { p_ids: filas.map((f) => f.id) }) : Promise.resolve({ data: [] }),
    vendedores.length ? supabase.from('vendedores').select('perfil_id, alias, slug').in('perfil_id', vendedores) : Promise.resolve({ data: [] }),
  ]);
  const porId = new Map(((nums ?? []) as Numeros[]).map((n) => [n.historia_id, n]));
  const alias = new Map(((vs ?? []) as { perfil_id: string; alias: string; slug: string | null }[]).map((v) => [v.perfil_id, v]));
  const total = (k: keyof Omit<Numeros, 'historia_id'>) => filas.reduce((s, f) => s + (porId.get(f.id)?.[k] ?? 0), 0);
  const vistas = total('vistas');
  const clics = total('productos') + total('comprar');

  return (
    <div className="space-y-6">
      <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi titulo="Historias" valor={mil(filas.length)} nota={`de ${mil(vendedores.length)} tiendas`} />
        <Kpi titulo="Vistas" valor={mil(vistas)} nota="una por persona" />
        <Kpi titulo="Clics en productos" valor={mil(clics)} nota={`${mil(total('comprar'))} con “Comprar”`} />
        <Kpi titulo="Clics a la tienda" valor={mil(total('tienda'))} nota={vistas ? `${Math.round((clics / vistas) * 100)}% de las vistas tocaron un producto` : undefined} />
      </section>

      <Aviso tipo="info">
        Solo fotos (sin videos por ahora). “Destacar” la pone primera en el inicio. “Ocultar” la saca del inicio y de la tienda sin borrarla: el vendedor la ve marcada.
      </Aviso>

      {filas.length === 0 ? (
        <p className="text-sm text-carbon-500">No hay historias en esta vista.</p>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {filas.map((h) => {
            const n = porId.get(h.id);
            const v = alias.get(h.vendedor_id);
            const vigente = h.vence_en > ahora;
            return (
              <li key={h.id} className="tarjeta flex gap-3 p-3">
                <a href={urlFoto(h.foto)} target="_blank" rel="noreferrer" className="shrink-0">
                  <img src={urlFoto(h.foto)} alt="" className={`h-32 w-[72px] rounded-xl object-cover ${h.estado === 'oculta' || !vigente ? 'opacity-60' : ''}`} />
                </a>
                <div className="min-w-0 flex-1 space-y-1.5">
                  <p className="flex flex-wrap items-center gap-1.5 text-[12px]">
                    {v ? (
                      <Link href={`/tienda/${v.slug || h.vendedor_id}`} className="font-extrabold text-violeta">{v.alias}</Link>
                    ) : (
                      <span className="font-bold">Tienda</span>
                    )}
                    <span className="rounded-full bg-lavanda px-2 py-0.5 font-bold text-violeta">{nombreCategoriaHistoria(h.categoria)}</span>
                    {h.estado === 'oculta' && <span className="rounded-full bg-error-bg px-2 py-0.5 font-bold text-error">Oculta</span>}
                    {!vigente && <span className="text-carbon-500">Terminó</span>}
                  </p>
                  {h.texto && <p className="line-clamp-2 text-[13px] text-tinta">{h.texto}</p>}
                  <p className="text-[12px] text-carbon-500">
                    {mil(n?.vistas ?? 0)} vistas · {mil(n?.productos ?? 0)} productos · {mil(n?.comprar ?? 0)} comprar · {mil(n?.tienda ?? 0)} tienda · {h.prendas.length} enlazados
                  </p>
                  <AccionesHistoria id={h.id} oculta={h.estado === 'oculta'} destacada={h.destacada} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
