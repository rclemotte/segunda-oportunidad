import Link from 'next/link';
import { Check, Coins, Landmark, PiggyBank, Plus, RotateCcw } from 'lucide-react';
import { requerirSesion } from '@/lib/sesion';
import { gs } from '@/lib/format';
import { urlFoto } from '@/lib/storage';
import { pts } from '@/lib/club';
import { type Beneficio, condicionesCortas, TIPOS_ENTIDAD, titularBeneficio } from '@/lib/financieras';
import { NOMBRE_AHORRO, type Ahorro } from '@/components/club/TuAhorro';
import { Titulo } from '@/components/ui/Titulo';
import { Aviso } from '@/components/ui/Aviso';
import { alternarEntidad } from './actions';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Mis beneficios' };

type Entidad = { id: string; nombre: string; tipo: string; logo_path: string | null; promos: number; mia: boolean };

/** Mi cuenta → Mis beneficios (0054): bancos elegidos, promociones, ahorro real y beneficios futuros estimados, separados */
export default async function MisBeneficios() {
  const { supabase } = await requerirSesion('/cuenta/beneficios');
  const [{ data: ent, error }, { data: bens }, { data: ah }, { data: ptsDet }] = await Promise.all([
    supabase.rpc('entidades_elegibles'),
    supabase.rpc('beneficios_bancarios'),
    supabase.rpc('mi_ahorro'),
    supabase.rpc('mis_puntos_detalle'),
  ]);
  const entidades = (ent ?? []) as Entidad[];
  const mias = new Set(entidades.filter((e) => e.mia).map((e) => e.id));
  const todas = (bens ?? []) as Beneficio[];
  const promos = mias.size ? todas.filter((b) => mias.has(b.entidad_id!)) : todas;
  const ahorro = ah as Ahorro | null;
  const porTipo = Object.entries(ahorro?.por_tipo ?? {}).filter(([, v]) => Number(v) > 0);
  const puntos = (ptsDet ?? {}) as { disponibles?: number; pendientes?: number };

  return (
    <div className="contenedor max-w-3xl space-y-6 pt-4 md:pt-8">
      <Titulo titulo="Mis beneficios" subtitulo="Tus bancos, tus promociones y lo que ahorrás en Pasamanos" volver="/cuenta" />
      {error && <Aviso tipo="alerta">Esta sección todavía no está disponible.</Aviso>}

      {/* Ahorro efectivo: lo que ya ahorraste de verdad */}
      <section className="tarjeta space-y-3 p-5">
        <h2 className="flex items-center gap-2 font-extrabold text-violeta"><PiggyBank className="h-5 w-5" /> Lo que ya ahorraste</h2>
        <p className="text-3xl font-extrabold text-violeta">{gs(Number(ahorro?.total) || 0)}</p>
        <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
          {porTipo.map(([k, v]) => (
            <div key={k} className="flex justify-between border-b border-carbon/5 py-1">
              <dt className="text-carbon-500">{NOMBRE_AHORRO[k] ?? k}</dt>
              <dd className="font-semibold">{gs(Number(v))}</dd>
            </div>
          ))}
          <div className="flex justify-between border-b border-carbon/5 py-1">
            <dt className="text-carbon-500">Descuentos bancarios</dt>
            <dd className="font-semibold">{gs(0)}</dd>
          </div>
        </dl>
        <p className="text-[12px] text-carbon-500">Solo cuenta descuentos que ya se aplicaron en compras pagadas.</p>
      </section>

      {/* Beneficios futuros: todavía no recibidos */}
      <section className="tarjeta space-y-3 p-5">
        <h2 className="flex items-center gap-2 font-extrabold text-violeta"><RotateCcw className="h-5 w-5" /> Lo que vas a recibir (estimado)</h2>
        <dl className="space-y-1 text-sm">
          <div className="flex justify-between">
            <dt className="flex items-center gap-1.5 text-carbon-500"><Coins className="h-4 w-4" /> Puntos Club disponibles</dt>
            <dd className="font-semibold">{pts(Number(puntos.disponibles) || 0)}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-carbon-500">Puntos Club pendientes (se liberan 7 días después de recibir)</dt>
            <dd className="font-semibold">{pts(Number(puntos.pendientes) || 0)}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-carbon-500">Reintegros bancarios estimados</dt>
            <dd className="font-semibold">{gs(0)}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-carbon-500">Reintegros confirmados por tu banco</dt>
            <dd className="font-semibold">{gs(0)}</dd>
          </div>
        </dl>
        <p className="text-[12px] text-carbon-500">
          Un reintegro es una estimación hasta que tu banco lo acredita. Cuando se pueda pagar con tarjeta en Pasamanos, acá vas a ver tus compras en cuotas y tus reintegros.
        </p>
      </section>

      {/* Bancos y cooperativas */}
      <section className="tarjeta space-y-3 p-5">
        <h2 className="flex items-center gap-2 font-extrabold text-violeta"><Landmark className="h-5 w-5" /> Tus bancos y cooperativas</h2>
        <p className="text-sm text-carbon-500">Marcá con cuáles operás y te mostramos primero sus beneficios. Es opcional y no pedimos datos de tus tarjetas.</p>
        {!entidades.length ? (
          <p className="text-sm text-carbon-500">Todavía no hay entidades con promociones en Pasamanos. Estamos sumando bancos y cooperativas.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {entidades.map((e) => (
              <form key={e.id} action={alternarEntidad}>
                <input type="hidden" name="entidad" value={e.id} />
                <input type="hidden" name="mia" value={e.mia ? '1' : '0'} />
                <button className={`chip gap-2 ${e.mia ? 'chip-activo' : ''}`} title={TIPOS_ENTIDAD[e.tipo]}>
                  {e.mia ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
                  {e.logo_path && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={urlFoto(e.logo_path)} alt="" className="h-5 w-5 rounded object-contain" />
                  )}
                  {e.nombre}
                </button>
              </form>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="font-extrabold text-violeta">{mias.size ? 'Promociones de tus bancos' : 'Promociones vigentes'}</h2>
        {!promos.length ? (
          <p className="text-sm text-carbon-500">No hay promociones vigentes{mias.size ? ' de tus bancos' : ''} por ahora.</p>
        ) : (
          <ul className="space-y-2">
            {promos.map((b) => (
              <li key={b.id} className="tarjeta flex items-start gap-3 p-4 text-sm">
                {b.logo_path ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={urlFoto(b.logo_path)} alt="" className="h-9 w-9 shrink-0 rounded-lg object-contain" />
                ) : (
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-lavanda text-[11px] font-extrabold text-violeta">{b.entidad.slice(0, 2).toUpperCase()}</span>
                )}
                <span>
                  <b className="text-violeta">{titularBeneficio(b)}</b> con {b.entidad}
                  <span className="block text-[12px] text-carbon-500">{[b.nombre, ...condicionesCortas(b)].join(' · ')}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
        <Link href="/beneficios" className="text-sm font-bold text-violeta underline">Ver todos los beneficios y sus condiciones</Link>
      </section>
    </div>
  );
}
