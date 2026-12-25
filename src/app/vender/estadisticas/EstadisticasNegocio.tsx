import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { nombreCategoria, textoTalle } from '@/lib/catalogo';
import { gs } from '@/lib/format';
import { nombreCanal } from '@/lib/ventaLocal';
import { Pestanas } from '@/components/ui/Pestanas';
import { Titulo } from '@/components/ui/Titulo';
import { Barra, Desglose } from '@/components/vendedor/Desglose';
import { VentasPorDia } from './VentasPorDia';

export const PESTANAS_ESTADISTICAS = [
  { v: 'negocio', label: 'Mi negocio', href: '/vender/estadisticas' },
  { v: 'pasamanos', label: 'En Pasamanos', href: '/vender/estadisticas?ver=pasamanos' },
];

/** estadisticas_negocio (0108) */
export type DatosNegocio = {
  ventas: number;
  cantidad: number;
  unidades: number;
  ventas_antes: number;
  por_dia: { dia: string; total: number }[];
  semana: number[];
  canales: Record<string, number>;
  productos: { titulo: string; unidades: number; total: number }[];
  categorias: { categoria: string; total: number }[];
  clientes: number;
  clientes_volvieron: number;
  mejores_clientes: { id: string; nombre: string; compras: number; total: number }[];
  empleados: { id: string; nombre: string; ventas: number; total: number }[];
  quietos: { unidades: number; valor: number };
  quietos_lista: { id: string; titulo: string; talle: string; stock: number; dias: number }[];
};
const DIAS_SEMANA = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
const n = (x: number) => x.toLocaleString('es-PY').replace(/,/g, '.');

/** Lo vendido por todos los canales: qué, cuándo, a quién y qué no se mueve */
export function EstadisticasNegocio({ e, dias }: { e: DatosNegocio; dias: number }) {
  const cambio = e.ventas_antes > 0 ? Math.round(((e.ventas - e.ventas_antes) / e.ventas_antes) * 100) : null;
  const topeProducto = Math.max(1, ...e.productos.map((p) => p.unidades));
  return (
    <div className="contenedor max-w-lg pt-4 md:pt-8">
      <Titulo titulo="Estadísticas" subtitulo="Todos tus canales juntos" volver="/vender" />
      <Pestanas etiqueta="Qué estadísticas ver" activa="negocio" pestanas={PESTANAS_ESTADISTICAS} />
      <nav className="mb-3 flex gap-1.5" aria-label="Período">
        {[7, 30, 90].map((d) => <Link key={d} href={`/vender/estadisticas?dias=${d}`} scroll={false} aria-current={d === dias ? 'true' : undefined} className={`chip h-10 px-3.5 text-[13px] ${d === dias ? 'chip-activo' : ''}`}>{d} días</Link>)}
      </nav>

      <section className="rounded-3xl bg-degrade-violeta p-4 text-center text-white" aria-label="Ventas del período">
        <p className="text-[12.5px] text-white/75">Vendiste en {dias} días</p>
        <p className="text-[clamp(26px,8vw,36px)] font-extrabold leading-tight">{gs(e.ventas)}</p>
        {cambio !== null && <p className="text-[12.5px] text-white/75">{cambio >= 0 ? '+' : '−'}{Math.abs(cambio)}% que los {dias} días anteriores</p>}
        <dl className="mt-3 grid grid-cols-[1fr_1fr_1.4fr] divide-x divide-white/20 border-t border-white/20 pt-3">
          {[['Ventas', n(e.cantidad)], ['Unidades', n(e.unidades)], ['Por venta', gs(e.cantidad ? Math.round(e.ventas / e.cantidad) : 0)]].map(([t, v]) => (
            <div key={t} className="min-w-0 px-1"><dt className="text-[11.5px] text-white/75">{t}</dt><dd className="whitespace-nowrap text-[clamp(12.5px,3.8vw,16px)] font-extrabold">{v}</dd></div>
          ))}
        </dl>
      </section>

      {e.cantidad === 0 ? (
        <p className="tarjeta mt-3 p-4 text-[13.5px] text-carbon-500">Todavía no hay ventas en este período. <Link href="/vender/caja/nueva" className="font-bold text-violeta underline">Registrá una venta</Link> y acá vas a ver qué se vende más y cuándo.</p>
      ) : (
        <>
          <h2 className="mb-2 mt-5 text-[16px] font-extrabold text-tinta">{dias > 45 ? 'Ventas por semana' : 'Ventas por día'}</h2>
          <VentasPorDia key={dias} serie={e.por_dia} />

          <section className="mt-5" aria-labelledby="productos">
            <h2 id="productos" className="mb-2 text-[16px] font-extrabold text-tinta">Lo que más vendés</h2>
            <ol className="tarjeta space-y-3 p-4">
              {e.productos.map((p) => (
                <li key={p.titulo}>
                  <div className="flex justify-between gap-3 text-[13px]"><span className="min-w-0 text-carbon-500">{p.titulo}</span><span className="whitespace-nowrap"><b className="text-tinta">{n(p.unidades)} unid.</b> <span className="text-carbon-500">{gs(p.total)}</span></span></div>
                  <Barra parte={p.unidades / topeProducto} />
                </li>
              ))}
            </ol>
          </section>

          <Desglose titulo="Por dónde vendés" total={e.ventas} filas={Object.entries(e.canales).sort((a, b) => b[1] - a[1]).map(([v, t]) => [nombreCanal(v), t])} vacio="" />
          {dias >= 30 && <DiasFuertes semana={e.semana} />}
          <Desglose titulo="Por categoría" total={e.ventas} filas={e.categorias.map((c) => [c.categoria ? nombreCategoria(c.categoria) : 'Sin categoría', c.total])} vacio="" />

          <section className="mt-5" aria-labelledby="mejores">
            <h2 id="mejores" className="text-[16px] font-extrabold text-tinta">Tus mejores clientes</h2>
            {e.clientes ? (
              <>
                <p className="mb-2 text-[13px] text-carbon-500">{e.clientes === 1 ? 'Te compró 1 cliente de tu agenda' : `Te compraron ${n(e.clientes)} clientes de tu agenda`}{e.clientes_volvieron > 0 && <> y <b className="text-tinta">{n(e.clientes_volvieron)}</b> {e.clientes_volvieron === 1 ? 'volvió' : 'volvieron'} a comprar</>}.</p>
                <Lista filas={e.mejores_clientes.map((c) => ({ id: c.id, href: `/vender/clientes/${c.id}`, titulo: c.nombre, nota: `${c.compras} ${c.compras === 1 ? 'compra' : 'compras'}`, valor: gs(c.total) }))} />
              </>
            ) : <p className="tarjeta mt-2 p-4 text-[13px] text-carbon-500">Elegí el cliente al registrar la venta para ver quién te compra más.</p>}
          </section>

          {e.empleados.length > 0 && (
            <section className="mt-5" aria-labelledby="equipo">
              <h2 id="equipo" className="mb-2 text-[16px] font-extrabold text-tinta">Quién vendió</h2>
              <Lista filas={e.empleados.map((x) => ({ id: x.id, href: `/vender/empleados/${x.id}`, titulo: x.nombre, nota: `${x.ventas} ${x.ventas === 1 ? 'venta' : 'ventas'}`, valor: gs(x.total) }))} />
            </section>
          )}
        </>
      )}

      {e.quietos.unidades > 0 && (
        <section className="mt-5" aria-labelledby="quietos">
          <h2 id="quietos" className="text-[16px] font-extrabold text-tinta">Lo que no se mueve</h2>
          <p className="mb-2 text-[13px] text-carbon-500">{e.quietos.unidades === 1 ? '1 unidad lleva' : `${n(e.quietos.unidades)} unidades llevan`} más de 60 días sin venderse: <b className="text-tinta">{gs(e.quietos.valor)}</b> a precio de venta.</p>
          <Lista filas={e.quietos_lista.map((p) => ({ id: p.id, href: `/vender/inventario/${p.id}`, titulo: p.titulo, nota: [p.talle && textoTalle(p.talle), `hace ${p.dias} días`].filter(Boolean).join(' · '), valor: `${p.stock} unid.` }))} />
          <Link href="/vender/multiplica" className="btn-secundario mt-2 w-full">Ponerles una promoción</Link>
        </section>
      )}
    </div>
  );
}

function DiasFuertes({ semana }: { semana: number[] }) {
  const tope = Math.max(1, ...semana);
  return (
    <section className="mt-5" aria-labelledby="semana">
      <h2 id="semana" className="mb-2 text-[16px] font-extrabold text-tinta">Qué día vendés más</h2>
      <ul className="tarjeta space-y-2.5 p-4 text-[13px]">
        {semana.map((t, i) => (
          <li key={i} className="grid grid-cols-[76px_1fr_auto] items-center gap-2"><span className="text-carbon-500">{DIAS_SEMANA[i]}</span><span className="-mt-1"><Barra parte={t / tope} /></span><b className="w-[92px] text-right text-tinta">{gs(t)}</b></li>
        ))}
      </ul>
    </section>
  );
}

function Lista({ filas }: { filas: { id: string; href: string; titulo: string; nota: string; valor: string }[] }) {
  return (
    <ul className="tarjeta divide-y divide-violeta-100 px-3.5">
      {filas.map((f) => (
        <li key={f.id}><Link href={f.href} className="flex min-h-[52px] items-center gap-3 py-2">
          <span className="min-w-0 flex-1"><span className="line-clamp-2 text-[14px] font-bold leading-tight text-tinta">{f.titulo}</span><span className="block text-[12px] text-carbon-500">{f.nota}</span></span>
          <b className="shrink-0 text-[14px]">{f.valor}</b><ChevronRight className="h-4 w-4 shrink-0 text-violeta" aria-hidden />
        </Link></li>
      ))}
    </ul>
  );
}
