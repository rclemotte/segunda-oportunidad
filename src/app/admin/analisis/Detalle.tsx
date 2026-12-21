import Link from 'next/link';
import { ChevronLeft, ChevronRight, Download, Search } from 'lucide-react';
import { fecha, fechaHora, gs } from '@/lib/format';
import { ESTADOS_PAGO, ESTADOS_PEDIDO } from '@/lib/catalogo';
import {
  ORDENES, POR_PAGINA, VISTAS, enlace, mil, n, nombreCategoria, nombreDepto, nombreEnvio, nombreGeneroA, nombrePlanA, nombreTipo,
  type Detalle as DatosDetalle, type Fila, type Params, type Vista,
} from '@/lib/analisis';

const th = 'px-2 py-1.5 font-semibold whitespace-nowrap';
const td = 'px-2 py-2 align-top';
const enlaceCls = 'font-bold text-violeta hover:underline';

function Columnas({ vista }: { vista: Vista }) {
  const cols: Record<Vista, [string, boolean?][]> = {
    personas: [['Persona'], ['Contacto'], ['Lugar'], ['Edad', true], ['Género'], ['Alta'], ['Tienda'], ['Compras', true], ['Compró', true], ['Visitas', true], ['Último uso']],
    compras: [['N°'], ['Fecha'], ['Comprador'], ['Lugar'], ['Tiendas'], ['Prendas', true], ['Pago'], ['Pedido'], ['Total', true]],
    ventas: [['Fecha'], ['Compra'], ['Prenda'], ['Tipo'], ['Marca'], ['Tienda'], ['Comprador'], ['Envío'], ['Estado'], ['Monto', true], ['Comisión', true]],
    vendedores: [['Tienda'], ['Dueño/a'], ['Plan'], ['Lugar'], ['Alta'], ['Activas', true], ['Publicadas', true], ['Vendidas', true], ['Monto', true], ['Comisión', true]],
    publicaciones: [['Prenda'], ['Tienda'], ['Tipo'], ['Marca'], ['Talle'], ['Precio', true], ['Estado'], ['Publicada']],
  };
  return (
    <thead>
      <tr className="text-left text-[12px] text-carbon-500">
        {cols[vista].map(([c, der]) => (
          <th key={c} className={`${th} ${der ? 'text-right' : ''}`}>{c}</th>
        ))}
      </tr>
    </thead>
  );
}

function FilaTabla({ vista, f, sp }: { vista: Vista; f: Fila; sp: Params }) {
  const ficha = (id: string, nombre: string) => (
    <Link href={enlace(sp, { persona: id })} className={enlaceCls}>{nombre || 'Sin nombre'}</Link>
  );
  const tienda = (id: string, alias: string) => (
    <Link href={enlace(sp, { vendedor: id })} className={enlaceCls} title="Ver solo esta tienda">{alias}</Link>
  );
  const prenda = (id: string, titulo: string) => (
    <Link href={`/admin/prendas/${id}`} className={enlaceCls}>{titulo}</Link>
  );
  const estadoPedido = (e: string) => (e ?? '').split(', ').map((x) => ESTADOS_PEDIDO[x]?.nombre ?? x).join(', ');

  switch (vista) {
    case 'personas':
      return (
        <tr>
          <td className={td}>{ficha(f.id, f.nombre)}</td>
          <td className={`${td} text-[12px]`}>{f.email}<br />{f.telefono}</td>
          <td className={td}>{nombreDepto(f.departamento)}{f.ciudad ? <span className="text-carbon-500"> · {f.ciudad}</span> : null}</td>
          <td className={`${td} text-right`}>{f.edad ?? '·'}</td>
          <td className={td}>{nombreGeneroA(f.genero)}</td>
          <td className={`${td} whitespace-nowrap`}>{fecha(f.creado_en)}</td>
          <td className={td}>{f.tienda ? tienda(f.id, f.tienda) : '·'}</td>
          <td className={`${td} text-right`}>{n(f.compras) || '·'}</td>
          <td className={`${td} whitespace-nowrap text-right`}>{n(f.monto) ? gs(f.monto) : '·'}</td>
          <td className={`${td} text-right`}>{n(f.visitas) || '·'}</td>
          <td className={`${td} whitespace-nowrap text-[12px]`}>{f.ultimo_uso ? fechaHora(f.ultimo_uso) : '·'}</td>
        </tr>
      );
    case 'compras':
      return (
        <tr>
          <td className={`${td} font-bold`}>#{f.numero}</td>
          <td className={`${td} whitespace-nowrap`}>{fechaHora(f.creado_en)}</td>
          <td className={td}>{ficha(f.comprador_id, f.comprador)}</td>
          <td className={td}>{nombreDepto(f.departamento)}</td>
          <td className={td}>{f.tiendas ?? '·'}</td>
          <td className={`${td} text-right`}>{n(f.prendas)}</td>
          <td className={td}>{ESTADOS_PAGO[f.estado_pago]?.nombre ?? f.estado_pago}</td>
          <td className={`${td} text-[12px]`}>{estadoPedido(f.estados)}</td>
          <td className={`${td} whitespace-nowrap text-right font-semibold`}>{gs(f.total_gs)}</td>
        </tr>
      );
    case 'ventas':
      return (
        <tr>
          <td className={`${td} whitespace-nowrap`}>{fecha(f.dia)}</td>
          <td className={`${td} font-bold`}>#{f.numero}</td>
          <td className={td}>{prenda(f.prenda_id, f.titulo)}</td>
          <td className={td}>{nombreTipo(f.tipo)}<span className="block text-[11px] text-carbon-500">{nombreCategoria(f.categoria)}</span></td>
          <td className={td}>{f.marca}</td>
          <td className={td}>{tienda(f.vendedor_id, f.tienda)}<span className="block text-[11px] text-carbon-500">{nombrePlanA(f.plan)}</span></td>
          <td className={td}>{ficha(f.comprador_id, f.comprador)}<span className="block text-[11px] text-carbon-500">{nombreDepto(f.departamento)}</span></td>
          <td className={`${td} text-[12px]`}>{nombreEnvio(f.metodo_envio)}</td>
          <td className={`${td} text-[12px]`}>{estadoPedido(f.estado)}</td>
          <td className={`${td} whitespace-nowrap text-right font-semibold`}>{gs(f.monto)}</td>
          <td className={`${td} whitespace-nowrap text-right`}>{gs(f.comision)}</td>
        </tr>
      );
    case 'vendedores':
      return (
        <tr>
          <td className={td}>
            {tienda(f.id, f.alias)}
            <Link href={`/admin/ventas/${f.id}`} className="block text-[11px] text-carbon-500 hover:underline">Ventas por vendedor →</Link>
          </td>
          <td className={td}>{ficha(f.id, f.nombre)}<span className="block text-[11px] text-carbon-500">{[nombreGeneroA(f.genero), f.edad ? `${f.edad} años` : null].filter(Boolean).join(' · ')}</span></td>
          <td className={td}>{nombrePlanA(f.plan)}</td>
          <td className={td}>{nombreDepto(f.departamento)}{f.ciudad ? <span className="text-carbon-500"> · {f.ciudad}</span> : null}</td>
          <td className={`${td} whitespace-nowrap`}>{fecha(f.creado_en)}<span className="block text-[11px] text-carbon-500">{f.estado_kyc === 'aprobado' ? 'aprobado' : f.estado_kyc}</span></td>
          <td className={`${td} text-right`}>{n(f.activas) || '·'}</td>
          <td className={`${td} text-right`}>{n(f.publicadas) || '·'}</td>
          <td className={`${td} text-right`}>{n(f.ventas) || '·'}</td>
          <td className={`${td} whitespace-nowrap text-right font-semibold`}>{n(f.monto) ? gs(f.monto) : '·'}</td>
          <td className={`${td} whitespace-nowrap text-right`}>{n(f.comision) ? gs(f.comision) : '·'}</td>
        </tr>
      );
    case 'publicaciones':
      return (
        <tr>
          <td className={td}>{prenda(f.id, f.titulo)}</td>
          <td className={td}>{tienda(f.vendedor_id, f.tienda)}<span className="block text-[11px] text-carbon-500">{nombrePlanA(f.plan)}</span></td>
          <td className={td}>{nombreTipo(f.tipo)}<span className="block text-[11px] text-carbon-500">{nombreCategoria(f.categoria)}</span></td>
          <td className={td}>{f.marca || '·'}</td>
          <td className={td}>{f.talle}</td>
          <td className={`${td} whitespace-nowrap text-right font-semibold`}>{gs(f.precio_gs)}</td>
          <td className={`${td} capitalize`}>{f.estado}</td>
          <td className={`${td} whitespace-nowrap`}>{fecha(f.creado_en)}</td>
        </tr>
      );
  }
}

/** El nivel más bajo: cada fila con enlace a su ficha, tienda o prenda. */
export function Detalle({ sp, vista, datos, error, totales }: { sp: Params; vista: Vista; datos: DatosDetalle | null; error?: string; totales: Partial<Record<Vista, number>> }) {
  const pag = Math.max(1, Number(sp.pag) || 1);
  const total = n(datos?.total);
  const paginas = Math.max(1, Math.ceil(total / POR_PAGINA));
  const csv = enlace(sp, { ver: vista }, '/admin/analisis/csv');

  return (
    <section id="detalle" className="tarjeta space-y-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-extrabold text-tinta">Detalle</h2>
        <a href={csv} className="chip">
          <Download className="h-4 w-4" /> Descargar planilla
        </a>
      </div>
      <nav className="flex flex-wrap gap-2">
        {VISTAS.map((v) => (
          <Link key={v.valor} href={`${enlace(sp, { ver: v.valor, orden: undefined })}#detalle`} className={`chip ${v.valor === vista ? 'chip-activo' : ''}`}>
            {v.nombre}
            {totales[v.valor] != null && <span className="text-[11px] opacity-70">{mil(n(totales[v.valor]))}</span>}
          </Link>
        ))}
      </nav>
      <form method="get" action="/admin/analisis#detalle" className="flex flex-wrap gap-2">
        {Object.entries(sp)
          .filter(([k, v]) => v && !['q', 'orden', 'pag', 'persona'].includes(k))
          .map(([k, v]) => (
            <input key={k} type="hidden" name={k} value={v} />
          ))}
        <div className="relative min-w-[200px] flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-carbon-500" />
          <input
            name="q"
            defaultValue={sp.q}
            placeholder={vista === 'compras' ? 'Buscar comprador o N° de compra' : vista === 'personas' ? 'Buscar nombre, email o teléfono' : 'Buscar prenda, marca, tienda o persona'}
            className="campo h-10 pl-9 text-sm"
          />
        </div>
        <select name="orden" defaultValue={sp.orden ?? ''} className="campo h-10 w-auto text-sm">
          {ORDENES[vista].map((o) => (
            <option key={o.valor} value={o.valor}>{o.nombre}</option>
          ))}
        </select>
        {(vista === 'personas' || vista === 'vendedores' || vista === 'publicaciones') && (
          <label className="flex items-center gap-2 text-sm text-carbon-500">
            <input type="checkbox" name="nuevos" value="1" defaultChecked={sp.nuevos === '1'} /> Solo nuevas del período
          </label>
        )}
        <button type="submit" className="chip chip-activo">Buscar</button>
      </form>

      {error ? (
        <p className="text-sm text-red-600">{error}</p>
      ) : total === 0 ? (
        <p className="py-6 text-center text-sm text-carbon-500">No hay filas con estos filtros.</p>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-sm">
              <Columnas vista={vista} />
              <tbody className="divide-y divide-carbon/5">
                {datos!.filas.map((f, i) => (
                  <FilaTabla key={`${f.id ?? f.compra_id ?? ''}-${f.prenda_id ?? ''}-${i}`} vista={vista} f={f} sp={sp} />
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between text-[12px] text-carbon-500">
            <span>
              {mil((pag - 1) * POR_PAGINA + 1)}–{mil(Math.min(pag * POR_PAGINA, total))} de {mil(total)}
            </span>
            <span className="flex gap-2">
              {pag > 1 && (
                <Link href={`${enlace(sp, { pag: String(pag - 1) })}#detalle`} className="chip"><ChevronLeft className="h-4 w-4" /> Anterior</Link>
              )}
              {pag < paginas && (
                <Link href={`${enlace(sp, { pag: String(pag + 1) })}#detalle`} className="chip">Siguiente <ChevronRight className="h-4 w-4" /></Link>
              )}
            </span>
          </div>
        </>
      )}
    </section>
  );
}
