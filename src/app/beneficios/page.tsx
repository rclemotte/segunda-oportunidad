import Link from 'next/link';
import { BadgePercent, CalendarDays, Coins, CreditCard, Landmark, RotateCcw, Sparkles } from 'lucide-react';
import { crearClienteServidor } from '@/lib/supabase/server';
import { ProductosFinancieros } from '@/components/emprende/ProductosFinancieros';
import { BannerAds } from '@/components/ads/BannerAds';
import { servirAnuncios } from '@/lib/anuncios';
import { CATEGORIAS, nombreCategoria } from '@/lib/catalogo';
import { fecha } from '@/lib/format';
import { urlFoto } from '@/lib/storage';
import {
  type Beneficio,
  type ProductoFinanciero,
  condicionesCortas,
  EXPLICA_TIPO,
  MEDIOS,
  MODALIDADES,
  pesoBeneficio,
  TIPOS_ENTIDAD,
  TIPOS_PROMO,
  titularBeneficio,
} from '@/lib/financieras';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Beneficios bancarios' };

type Filtros = { entidad?: string; tipo?: string; categoria?: string; modalidad?: string; orden?: string };

async function cargarProductos(): Promise<ProductoFinanciero[]> {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) return [];
  const { data, error } = await crearClienteServidor().rpc('productos_financieros_para', { p_publico: 'compradores' });
  if (error) return [];
  return (data ?? []) as ProductoFinanciero[];
}

async function cargar(): Promise<Beneficio[]> {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) return [];
  const { data, error } = await crearClienteServidor().rpc('beneficios_bancarios');
  if (error) return [];
  return (data ?? []) as Beneficio[];
}

/** Pasamanos Beneficios Bancarios (0053): todas las promociones de bancos, cooperativas y aliados publicadas */
export default async function Beneficios({ searchParams }: { searchParams: Filtros }) {
  // Pasamanos Ads (0067): campañas de aliados financieros autorizados, con etiqueta Patrocinado
  const [todos, productos, ads] = await Promise.all([cargar(), cargarProductos(), servirAnuncios('financiero', { limite: 3 })]);
  const f = searchParams;
  let lista = todos.filter(
    (b) =>
      (!f.entidad || b.entidad_id === f.entidad) &&
      (!f.tipo || b.tipo === f.tipo) &&
      (!f.categoria || !b.categorias?.length || b.categorias.includes(f.categoria)) &&
      (!f.modalidad || b.modalidades?.includes(f.modalidad)),
  );
  lista =
    f.orden === 'vence'
      ? [...lista].sort((a, b) => (a.hasta ?? '9999').localeCompare(b.hasta ?? '9999'))
      : [...lista].sort((a, b) => pesoBeneficio(b) - pesoBeneficio(a));

  const entidades = Array.from(new Map(todos.map((b) => [b.entidad_id!, { id: b.entidad_id!, nombre: b.entidad, logo: b.logo_path, tipo: b.entidad_tipo }])).values());
  const tipos = Array.from(new Set(todos.map((b) => b.tipo)));
  const modalidades = Array.from(new Set(todos.flatMap((b) => b.modalidades ?? [])));
  const url = (cambio: Partial<Filtros>) => {
    const p = new URLSearchParams();
    const n = { ...f, ...cambio };
    (Object.keys(n) as (keyof Filtros)[]).forEach((k) => n[k] && p.set(k, n[k]!));
    const s = p.toString();
    return `/beneficios${s ? `?${s}` : ''}`;
  };

  return (
    <div className="contenedor space-y-8 pt-4 md:pt-8">
      <section className="relative overflow-hidden rounded-[28px] bg-degrade-violeta px-6 py-8 text-white md:px-12 md:py-12">
        <div className="relative z-10 max-w-2xl">
          <p className="flex items-center gap-2 text-sm font-bold text-lila">
            <Landmark className="h-4 w-4" /> Pasamanos Beneficios Bancarios
          </p>
          <h1 className="mt-2 text-[28px] font-extrabold leading-tight tracking-tight md:text-4xl">
            Los beneficios de tu banco y tu cooperativa, <span className="text-lila">en un solo lugar.</span>
          </h1>
          <p className="mt-3 text-sm text-white/75 md:text-base">
            Descuentos, reintegros y promociones de las entidades que trabajan con Pasamanos. Se pueden sumar a Multiplica y al Club cuando la
            promoción lo permite.
          </p>
        </div>
        <Sparkles className="absolute -right-6 -top-6 h-40 w-40 text-white/5" />
      </section>

      {ads.items.length > 0 && <BannerAds items={ads.items} alto="categoria" />}

      {/* Tres cosas distintas: no se confunden ni se cuentan dos veces */}
      <section className="grid gap-3 md:grid-cols-3">
        <Concepto icono={<BadgePercent className="h-5 w-5" />} titulo="Descuento inmediato" texto="Se resta en el momento: pagás menos." />
        <Concepto icono={<RotateCcw className="h-5 w-5" />} titulo="Reintegro bancario" texto="Pagás el total y después tu banco te devuelve una parte, en el plazo que fije el banco." />
        <Concepto icono={<Coins className="h-5 w-5" />} titulo="Cashback del Club" texto="Puntos de Pasamanos Club para tus próximas compras, que pone la tienda." href="/club" />
      </section>

      {!todos.length ? (
        <section className="tarjeta space-y-2 p-8 text-center">
          <CreditCard className="mx-auto h-8 w-8 text-violeta" />
          <p className="text-lg font-extrabold text-violeta">Muy pronto, beneficios de bancos y cooperativas</p>
          <p className="mx-auto max-w-md text-sm text-carbon-500">
            Estamos sumando entidades financieras. Mientras tanto, aprovechá los descuentos de{' '}
            <Link href="/club" className="font-bold text-violeta underline">Pasamanos Club</Link> y de las tiendas.
          </p>
        </section>
      ) : (
        <>
          {entidades.length > 1 && (
            <section className="sin-scroll -mx-4 flex gap-3 overflow-x-auto px-4 md:mx-0 md:flex-wrap md:px-0">
              <Link href={url({ entidad: undefined })} className={`chip shrink-0 ${!f.entidad ? 'chip-activo' : ''}`}>Todas las entidades</Link>
              {entidades.map((e) => (
                <Link key={e.id} href={url({ entidad: e.id })} className={`chip shrink-0 gap-2 ${f.entidad === e.id ? 'chip-activo' : ''}`}>
                  {e.logo && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={urlFoto(e.logo)} alt="" className="h-5 w-5 rounded object-contain" />
                  )}
                  {e.nombre}
                </Link>
              ))}
            </section>
          )}

          <form className="tarjeta grid gap-3 p-4 sm:grid-cols-4" action="/beneficios">
            {f.entidad && <input type="hidden" name="entidad" value={f.entidad} />}
            <Select nombre="tipo" etiqueta="Beneficio" valor={f.tipo} opciones={tipos.map((t) => [t, TIPOS_PROMO[t] ?? t])} />
            <Select nombre="categoria" etiqueta="Categoría" valor={f.categoria} opciones={CATEGORIAS.map((c) => [c.slug, c.nombre])} />
            <Select nombre="modalidad" etiqueta="Modalidad" valor={f.modalidad} opciones={modalidades.map((m) => [m, MODALIDADES[m] ?? m])} />
            <label className="block">
              <span className="etiqueta-campo">Ordenar</span>
              <select name="orden" defaultValue={f.orden ?? ''} className="campo">
                <option value="">Mayor beneficio</option>
                <option value="vence">Terminan antes</option>
              </select>
            </label>
            <button className="btn-primario sm:col-span-4">Filtrar</button>
          </form>

          {!lista.length ? (
            <p className="text-sm text-carbon-500">No hay beneficios con esos filtros. <Link href="/beneficios" className="font-bold text-violeta underline">Ver todos</Link></p>
          ) : (
            <section className="grid gap-4 md:grid-cols-2">
              {lista.map((b) => (
                <TarjetaBeneficio key={b.id} b={b} />
              ))}
            </section>
          )}
        </>
      )}

      {productos.length > 0 && (
        <section className="space-y-3">
          <div>
            <h2 className="text-xl font-extrabold text-tinta">Abrí tu cuenta o pedí tu tarjeta</h2>
            <p className="text-sm text-carbon-500">Productos de las entidades que trabajan con Pasamanos, en su página oficial.</p>
          </div>
          <ProductosFinancieros productos={productos} origen="beneficios" />
          <p className="text-sm text-carbon-500">
            ¿Tenés una tienda o revendés? Mirá los créditos para comercios en{' '}
            <Link href="/vender/emprende" className="font-bold text-violeta underline">Pasamanos Emprende</Link>.
          </p>
        </section>
      )}

      <section className="space-y-2 rounded-2xl bg-lavanda/50 p-5 text-[13px] text-carbon-500">
        <p className="font-bold text-violeta">Para tener en cuenta</p>
        <p>
          Cada beneficio lo da la entidad indicada, con sus propias condiciones. Que una promoción aparezca acá no garantiza que te corresponda: depende
          de tu tarjeta, tus límites, los topes del banco y las bases de cada promoción. Los reintegros los acredita tu banco; Pasamanos no los descuenta
          por adelantado.
        </p>
        <p>Pasamanos no otorga créditos: las cuotas y la financiación las da la entidad emisora de tu tarjeta.</p>
      </section>
    </div>
  );
}

function TarjetaBeneficio({ b }: { b: Beneficio }) {
  const cond = condicionesCortas(b);
  return (
    <article className="tarjeta flex flex-col gap-3 p-5">
      <div className="flex items-center gap-3">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-lavanda">
          {b.logo_path ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={urlFoto(b.logo_path)} alt={b.entidad} className="h-full w-full object-contain" />
          ) : (
            <span className="font-extrabold text-violeta">{b.entidad.slice(0, 2).toUpperCase()}</span>
          )}
        </div>
        <div className="min-w-0">
          <p className="text-[12px] font-bold text-carbon-500">
            {b.entidad}
            {b.entidad_tipo ? ` · ${TIPOS_ENTIDAD[b.entidad_tipo]}` : ''}
          </p>
          <h2 className="text-lg font-extrabold leading-tight text-tinta">{titularBeneficio(b)}</h2>
        </div>
      </div>
      <p className="text-sm font-semibold">{b.nombre}</p>
      <p className="text-[13px] text-carbon-500">{EXPLICA_TIPO[b.tipo]}{b.tipo === 'reintegro' && b.acreditacion_dias ? ` Lo acredita tu entidad en hasta ${b.acreditacion_dias} días.` : ''}</p>
      <div className="flex flex-wrap gap-1.5 text-[12px]">
        {(b.tarjetas?.length ? b.tarjetas : []).map((t) => (
          <span key={t} className="rounded-full bg-carbon/5 px-2.5 py-1 font-semibold">{t}</span>
        ))}
        {(b.medios ?? []).map((m) => (
          <span key={m} className="rounded-full bg-lavanda px-2.5 py-1 font-semibold text-violeta">{MEDIOS[m] ?? m}</span>
        ))}
        {b.cuotas?.length > 0 && <span className="rounded-full bg-lila px-2.5 py-1 font-bold text-violeta">{b.cuotas.filter((c) => c > 1).join(', ')} cuotas</span>}
        {b.acumula_club && <span className="rounded-full bg-lila/60 px-2.5 py-1 font-bold text-violeta">Acumulable con el Club</span>}
        {b.acumula_multiplica && <span className="rounded-full bg-lila/60 px-2.5 py-1 font-bold text-violeta">Acumulable con Multiplica</span>}
      </div>
      <p className="text-[12px] text-carbon-500">
        {[
          ...cond,
          b.categorias?.length ? `en ${b.categorias.map(nombreCategoria).join(', ')}` : '',
          b.con_tiendas ? 'en tiendas participantes' : '',
          b.modalidades?.length ? b.modalidades.map((m) => MODALIDADES[m]?.toLowerCase()).join(', ') : '',
        ]
          .filter(Boolean)
          .join(' · ')}
      </p>
      <p className="flex items-center gap-1.5 text-[12px] text-carbon-500">
        <CalendarDays className="h-3.5 w-3.5" />
        {b.hasta ? `Hasta el ${fecha(b.hasta)}` : 'Sin fecha de fin anunciada'}
        {b.financia ? ` · Beneficio de ${b.financia}` : ''}
      </p>
      {(b.condiciones || b.enlace_url) && (
        <details className="text-[12px] text-carbon-500">
          <summary className="cursor-pointer font-bold text-violeta">Bases y condiciones</summary>
          {b.condiciones && <p className="mt-1 whitespace-pre-line">{b.condiciones}</p>}
          {b.enlace_url && (
            <a href={b.enlace_url} target="_blank" rel="noopener noreferrer" className="mt-1 inline-block font-bold text-violeta underline">
              Ver en el sitio de {b.entidad}
            </a>
          )}
        </details>
      )}
    </article>
  );
}

function Concepto({ icono, titulo, texto, href }: { icono: React.ReactNode; titulo: string; texto: string; href?: string }) {
  const contenido = (
    <>
      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-lavanda text-violeta">{icono}</span>
      <p className="mt-2 font-extrabold text-violeta">{titulo}</p>
      <p className="text-[13px] text-carbon-500">{texto}</p>
    </>
  );
  return href ? (
    <Link href={href} className="tarjeta block p-4">{contenido}</Link>
  ) : (
    <div className="tarjeta p-4">{contenido}</div>
  );
}

function Select({ nombre, etiqueta, valor, opciones }: { nombre: string; etiqueta: string; valor?: string; opciones: string[][] }) {
  return (
    <label className="block">
      <span className="etiqueta-campo">{etiqueta}</span>
      <select name={nombre} defaultValue={valor ?? ''} className="campo">
        <option value="">Todos</option>
        {opciones.map(([v, t]) => (
          <option key={v} value={v}>{t}</option>
        ))}
      </select>
    </label>
  );
}
