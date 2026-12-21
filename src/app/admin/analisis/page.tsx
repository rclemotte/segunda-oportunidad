import Link from 'next/link';
import { X } from 'lucide-react';
import { requerirAdmin } from '@/lib/sesion';
import { gs } from '@/lib/format';
import { Aviso } from '@/components/ui/Aviso';
import {
  AGRUPAR, ETIQUETA_FILTRO, METRICAS, OPCIONES, PERIODOS, POR_PAGINA, enlace, filtrosBase, mil, n, nombreCategoria, nombreDepto, nombreEdad,
  nombreEnvio, nombreGeneroA, nombrePlanA, nombreTipo, nombreValor, periodo, vistaDe,
  type Analisis, type Detalle as DatosDetalle, type Metrica, type Params,
} from '@/lib/analisis';
import { RANGOS_EDAD } from '@/lib/edad';
import { Filtros } from './Filtros';
import { Grafico } from './Grafico';
import { Corte, notaVentas } from './Cortes';
import { Detalle } from './Detalle';
import { FichaPersona } from './FichaPersona';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f-]{36}$/i;

/** Admin → Hoy → Análisis (0093): el negocio entero, con filtros combinables y detalle hasta cada persona, compra o prenda. */
export default async function AnalisisAdmin({ searchParams }: { searchParams: Params & { persona?: string } }) {
  const { supabase } = await requerirAdmin();
  const { persona, ...resto } = searchParams;
  const sp: Params = {};
  for (const [k, v] of Object.entries(resto)) if (typeof v === 'string' && v) sp[k] = v;

  if (persona && UUID.test(persona)) {
    const { data, error } = await supabase.rpc('admin_analisis_persona', { p_id: persona });
    if (error) return <Aviso tipo="alerta">Falta correr la migración 0093 en Supabase. ({error.message})</Aviso>;
    return <FichaPersona ficha={data} sp={sp} />;
  }

  const vista = vistaDe(sp);
  const filtros = filtrosBase(sp);
  const pag = Math.max(1, Number(sp.pag) || 1);
  const porVista: Record<string, Metrica> = { compras: 'compras', ventas: 'monto', personas: 'registros', vendedores: 'ventas', publicaciones: 'publicaciones' };
  const metrica: Metrica = METRICAS.some((m) => m.valor === sp.metrica) ? (sp.metrica as Metrica) : porVista[vista];
  const per = periodo(sp);

  const [{ data, error }, det, tienda] = await Promise.all([
    supabase.rpc('admin_analisis', { p_filtros: filtros }),
    supabase.rpc('admin_analisis_detalle', { p_filtros: filtros, p_que: vista, p_limite: POR_PAGINA, p_desde: (pag - 1) * POR_PAGINA }),
    sp.vendedor && UUID.test(sp.vendedor)
      ? supabase.from('vendedores').select('alias').eq('perfil_id', sp.vendedor).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  if (error) return <Aviso tipo="alerta">Falta correr la migración 0093 en Supabase. ({error.message})</Aviso>;

  const a = data as Analisis;
  const k = a.kpis;
  const agrupar = a.filtros.agrupar;
  const aliasTienda = (tienda.data as { alias?: string } | null)?.alias ?? 'Tienda elegida';

  // Filtros activos (pastillas con ✕)
  const activos = Object.keys(ETIQUETA_FILTRO)
    .filter((c) => sp[c])
    .map((c) => ({ clave: c, texto: `${ETIQUETA_FILTRO[c]}: ${c === 'vendedor' ? aliasTienda : nombreValor(c, sp[c]!)}` }));
  const limpiarTodo: Params = Object.fromEntries(Object.keys(ETIQUETA_FILTRO).map((c) => [c, undefined]));

  const quitar = (c: string) => `${enlace(sp, { [c]: undefined })}`;
  const poner = (c: string, v: string) => enlace(sp, { [c]: v });

  // Tarjetas de números: cada una abre el detalle que la explica
  const tarjetas: { titulo: string; valor: string; nota: string; href: string }[] = [
    { titulo: 'Compras', valor: mil(k.compras), nota: `${mil(k.compras_aprobadas)} aprobadas · ${mil(k.compradores)} personas`, href: enlace(sp, { ver: 'compras' }) },
    { titulo: 'Monto vendido', valor: gs(k.monto), nota: `${mil(k.prendas_vendidas)} prendas · ticket ${gs(k.ticket)}`, href: enlace(sp, { ver: 'ventas' }) },
    { titulo: 'Comisión Pasamanos', valor: gs(k.comision), nota: k.monto > 0 ? `${Math.round((k.comision / k.monto) * 100)}% de lo vendido` : 'de las ventas aprobadas', href: enlace(sp, { ver: 'ventas', orden: 'monto' }) },
    { titulo: 'Usuarios', valor: mil(k.usuarios), nota: `${mil(k.usuarios_nuevos)} nuevos en el período`, href: enlace(sp, { ver: 'personas', nuevos: '1' }) },
    { titulo: 'Entraron', valor: mil(k.activos), nota: `${mil(k.visitas)} visitas · ${mil(k.fichas)} prendas vistas`, href: enlace(sp, { ver: 'personas', orden: 'visitas' }) },
    { titulo: 'Compradores', valor: mil(k.compradores_aprobados), nota: 'con pago aprobado en el período', href: enlace(sp, { ver: 'personas', orden: 'monto' }) },
    { titulo: 'Vendedores', valor: mil(k.vendedores), nota: `${mil(k.vendedores_nuevos)} nuevos · ${mil(k.vendedores_con_ventas)} vendieron`, href: enlace(sp, { ver: 'vendedores' }) },
    { titulo: 'Publicaciones activas', valor: mil(k.publicaciones_activas), nota: `${mil(k.publicaciones_nuevas)} nuevas · ${mil(k.vendedores_con_publicaciones)} tiendas`, href: enlace(sp, { ver: 'publicaciones', nuevos: '1' }) },
  ];

  const ocultos: Record<string, string> = {};
  for (const c of ['ver', 'metrica', 'vendedor', 'agrupar', 'q', 'orden', 'nuevos'] as const) if (sp[c]) ocultos[c] = sp[c]!;
  if (per.periodo !== 'rango') ocultos.periodo = per.periodo;

  const det_ = det as { data: DatosDetalle | null; error: { message: string } | null };

  return (
    <div className="space-y-5">
      {/* Período */}
      <div className="flex flex-wrap items-center gap-2">
        {PERIODOS.map((p) => (
          <Link key={p.valor} href={enlace(sp, { periodo: p.valor })} className={`chip ${per.periodo === p.valor ? 'chip-activo' : ''}`}>
            {p.nombre}
          </Link>
        ))}
        <span className="mx-1 h-5 w-px bg-carbon/10" />
        {AGRUPAR.map((g) => (
          <Link key={g.valor} href={enlace(sp, { agrupar: g.valor })} className={`chip ${agrupar === g.valor ? 'chip-activo' : ''}`}>
            {g.nombre}
          </Link>
        ))}
      </div>

      <Filtros
        valores={sp as Record<string, string>}
        desde={per.desde}
        hasta={per.hasta}
        ocultos={ocultos}
        campos={[
          { clave: 'quien', etiqueta: 'Quiénes', opciones: OPCIONES.quien },
          { clave: 'departamento', etiqueta: 'Departamento', opciones: OPCIONES.departamento },
          { clave: 'genero', etiqueta: 'Género', opciones: OPCIONES.genero },
          { clave: 'edad', etiqueta: 'Edad', opciones: OPCIONES.edad },
          { clave: 'plan', etiqueta: 'Plan de la tienda', opciones: OPCIONES.plan },
          { clave: 'categoria', etiqueta: 'Categoría', opciones: OPCIONES.categoria },
          { clave: 'tipo', etiqueta: 'Tipo de prenda', opciones: OPCIONES.tipo },
        ]}
      />

      {activos.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {activos.map((f) => (
            <Link key={f.clave} href={quitar(f.clave)} className="chip chip-activo">
              {f.texto} <X className="h-3.5 w-3.5" />
            </Link>
          ))}
          <Link href={enlace(sp, limpiarTodo)} className="text-sm font-bold text-violeta">Limpiar filtros</Link>
        </div>
      )}

      {/* Números del período */}
      <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {tarjetas.map((t) => (
          <Link key={t.titulo} href={`${t.href}#detalle`} className="tarjeta block p-4 transition hover:border-violeta-300">
            <p className="text-[12px] font-semibold text-carbon-500">{t.titulo}</p>
            <p className="mt-1 text-lg font-extrabold text-tinta">{t.valor}</p>
            <p className="mt-0.5 text-[11px] text-carbon-500">{t.nota}</p>
          </Link>
        ))}
      </section>

      {/* Movimientos en el tiempo */}
      <section className="tarjeta space-y-3 p-4">
        <h2 className="text-lg font-extrabold text-tinta">Movimientos {agrupar === 'dia' ? 'por día' : agrupar === 'semana' ? 'por semana' : 'por mes'}</h2>
        <nav className="flex flex-wrap gap-2">
          {METRICAS.map((m) => (
            <Link key={m.valor} href={enlace(sp, { metrica: m.valor, ver: m.vista })} className={`chip ${metrica === m.valor ? 'chip-activo' : ''}`}>
              {m.nombre}
            </Link>
          ))}
        </nav>
        <Grafico serie={a.serie} metrica={metrica} agrupar={agrupar} enlacePeriodo={(d, h) => `${enlace(sp, { desde: d, hasta: h, agrupar: undefined })}#detalle`} />
      </section>

      {/* Cortes: tocar una fila filtra todo */}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <Corte
          titulo="Edad"
          medida="usuarios · compraron"
          elegido={sp.edad}
          quitar={quitar('edad')}
          filas={[...RANGOS_EDAD.map((r) => r.clave as string), 'sin_dato']
            .map((c) => a.cortes.edad.find((x) => x.clave === c) ?? { clave: c, personas: 0, compradores: 0, monto: 0 })
            .filter((x) => n(x.personas) > 0 || x.clave === sp.edad)
            .map((x) => ({ clave: x.clave, nombre: nombreEdad(x.clave), valor: x.personas, nota: n(x.compradores) ? `${mil(n(x.compradores))} compraron · ${gs(n(x.monto))}` : '', href: poner('edad', x.clave) }))}
        />
        <Corte
          titulo="Género"
          medida="usuarios · compraron"
          elegido={sp.genero}
          quitar={quitar('genero')}
          filas={a.cortes.genero
            .filter((x) => n(x.personas) > 0 || x.clave === sp.genero)
            .sort((x, y) => n(y.personas) - n(x.personas))
            .map((x) => ({ clave: x.clave, nombre: nombreGeneroA(x.clave), valor: x.personas, nota: n(x.compradores) ? `${mil(n(x.compradores))} compraron · ${gs(n(x.monto))}` : '', href: poner('genero', x.clave) }))}
        />
        <Corte
          titulo="Departamento"
          medida="usuarios · compraron"
          elegido={sp.departamento}
          quitar={quitar('departamento')}
          filas={a.cortes.departamento
            .filter((x) => n(x.personas) > 0 || x.clave === sp.departamento)
            .map((x) => ({ clave: x.clave, nombre: nombreDepto(x.clave), valor: x.personas, nota: n(x.compradores) ? `${mil(n(x.compradores))} compraron · ${gs(n(x.monto))}` : '', href: poner('departamento', x.clave) }))}
        />
        <Corte
          titulo="Plan de las tiendas"
          medida="tiendas · vendieron"
          elegido={sp.plan}
          quitar={quitar('plan')}
          filas={a.cortes.plan
            .filter((x) => n(x.vendedores) > 0 || n(x.ventas) > 0 || x.clave === sp.plan)
            .sort((x, y) => n(y.vendedores) - n(x.vendedores))
            .map((x) => ({ clave: x.clave, nombre: nombrePlanA(x.clave), valor: x.vendedores, nota: notaVentas(x.ventas, x.monto), href: poner('plan', x.clave) }))}
        />
        <Corte
          titulo="Categoría"
          medida="publicaciones activas · vendidas"
          elegido={sp.categoria}
          quitar={quitar('categoria')}
          filas={a.cortes.categoria
            .filter((x) => x.clave !== 'sin_dato')
            .map((x) => ({ clave: x.clave, nombre: nombreCategoria(x.clave), valor: x.activas, nota: notaVentas(x.ventas, x.monto), href: poner('categoria', x.clave) }))}
        />
        <Corte
          titulo="Tipo de prenda"
          medida="publicaciones activas · vendidas"
          elegido={sp.tipo}
          quitar={quitar('tipo')}
          filas={a.cortes.tipo
            .filter((x) => x.clave !== 'sin_dato')
            .slice(0, 12)
            .map((x) => ({ clave: x.clave, nombre: nombreTipo(x.clave), valor: x.activas, nota: notaVentas(x.ventas, x.monto), href: poner('tipo', x.clave) }))}
        />
      </div>

      {/* Rankings */}
      <div className="grid gap-4 md:grid-cols-2">
        <Ranking
          titulo="Tiendas que más vendieron"
          filas={a.top_vendedores.map((v) => ({ nombre: v.alias, sub: `${nombrePlanA(v.plan)} · ${mil(n(v.ventas))} prendas`, valor: gs(n(v.monto)), href: poner('vendedor', v.id) }))}
        />
        <Ranking
          titulo="Quiénes más compraron"
          filas={a.top_compradores.map((c) => ({ nombre: c.nombre || 'Sin nombre', sub: `${mil(n(c.compras))} compras · ${mil(n(c.prendas))} prendas`, valor: gs(n(c.monto)), href: enlace(sp, { persona: c.id }) }))}
        />
        <Ranking
          titulo="Marcas más vendidas"
          filas={a.top_marcas.map((m) => ({ nombre: m.marca, sub: `${mil(n(m.ventas))} prendas`, valor: gs(n(m.monto)), href: `${enlace(sp, { ver: 'ventas', q: m.marca })}#detalle` }))}
        />
        <Ranking
          titulo="Formas de envío"
          filas={a.cortes.envio.map((e) => ({ nombre: nombreEnvio(e.clave), sub: `${mil(n(e.pedidos))} pedidos · ${mil(n(e.ventas))} prendas`, valor: gs(n(e.monto)) }))}
        />
      </div>

      <Detalle
        sp={sp}
        vista={vista}
        datos={det_.data}
        error={det_.error ? `No se pudo cargar el detalle: ${det_.error.message}` : undefined}
        totales={{ personas: k.usuarios, compras: k.compras, ventas: k.prendas_vendidas, vendedores: k.vendedores }}
      />

      <p className="text-[12px] text-carbon-500">
        Hora de Paraguay, sin admins ni logística. Venta = prenda de una compra con pago aprobado y no cancelada; el monto es el neto (sin envío, con
        descuentos), igual que en Ventas por vendedor. Edad, género y departamento se miran en quien compra para compras y ventas, y en el dueño de la
        tienda para tiendas y publicaciones. &quot;Entraron&quot; y &quot;visitas&quot; cuentan solo a quienes tienen sesión iniciada (desde el 21/12); las visitas
        sin cuenta están en Vercel → Analytics.
      </p>
    </div>
  );
}

function Ranking({ titulo, filas }: { titulo: string; filas: { nombre: string; sub: string; valor: string; href?: string }[] }) {
  return (
    <section className="tarjeta space-y-2 p-4">
      <h3 className="font-extrabold text-tinta">{titulo}</h3>
      {filas.length === 0 ? (
        <p className="text-sm text-carbon-500">Sin ventas con estos filtros.</p>
      ) : (
        <ol className="space-y-1">
          {filas.map((f, i) => (
            <li key={i}>
              {f.href ? (
                <Link href={f.href} className="flex items-center justify-between gap-2 rounded-lg px-1.5 py-1 text-sm hover:bg-violeta-50">
                  <FilaRanking i={i} {...f} />
                </Link>
              ) : (
                <div className="flex items-center justify-between gap-2 px-1.5 py-1 text-sm">
                  <FilaRanking i={i} {...f} />
                </div>
              )}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function FilaRanking({ i, nombre, sub, valor }: { i: number; nombre: string; sub: string; valor: string }) {
  return (
    <>
      <span className="min-w-0">
        <span className="block truncate font-semibold text-tinta">{i + 1}. {nombre}</span>
        <span className="block text-[11px] text-carbon-500">{sub}</span>
      </span>
      <span className="whitespace-nowrap font-semibold">{valor}</span>
    </>
  );
}
