import { fecha, gs } from '@/lib/format';
import { nombreCategoria } from '@/lib/catalogo';
import { urlFoto } from '@/lib/storage';
import { condicionesLote, nombreLogistica, nombreMercaderia, type Lote } from '@/lib/lotes';

function Fila({ t, children }: { t: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-3 border-b border-carbon/5 py-1.5 last:border-0">
      <span className="text-carbon-500">{t}</span>
      <span className="text-right font-semibold">{children}</span>
    </div>
  );
}

const unidades = (n: number) => `${n.toLocaleString('es-PY')} ${n === 1 ? 'unidad' : 'unidades'}`;

/** Ficha de solo lectura de un lote (proveedor y admin). */
export function ResumenLote({ lote: l }: { lote: Lote }) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section className="tarjeta space-y-3 p-5 text-sm">
        {l.fotos.length > 0 && (
          <div className="sin-scroll flex gap-2 overflow-x-auto">
            {l.fotos.map((f) => <img key={f} src={urlFoto(f)} alt="" className="h-32 w-28 shrink-0 rounded-xl bg-lavanda object-cover" />)}
          </div>
        )}
        <div>
          <Fila t="Categoría">{nombreCategoria(l.categoria)}</Fila>
          <Fila t="Mercadería">{nombreMercaderia(l.estado_mercaderia)}</Fila>
          <Fila t="Cantidad total">{unidades(l.cantidad_total)}</Fila>
          <Fila t="Inventario">{l.inventario === 'detallado' ? 'Detallado por variante' : 'Agrupado'}</Fila>
          {l.marcas.length > 0 && <Fila t="Marcas">{l.marcas.slice(0, 12).join(', ')}{l.marcas.length > 12 ? '…' : ''}</Fila>}
          {l.modelos.length > 0 && <Fila t="Modelos">{l.modelos.length > 8 ? `${l.modelos.length} modelos` : l.modelos.join(', ')}</Fila>}
          {l.talles.length > 0 && <Fila t="Talles">{l.talles.join(', ')}</Fila>}
          {l.colores.length > 0 && <Fila t="Colores">{l.colores.slice(0, 12).join(', ')}{l.colores.length > 12 ? '…' : ''}</Fila>}
          <Fila t="Fecha límite">{l.fecha_limite ? fecha(l.fecha_limite) : 'Sin fecha'}</Fila>
        </div>
        {l.descripcion && <p className="whitespace-pre-line rounded-xl bg-fondo p-3 text-carbon-600">{l.descripcion}</p>}
        {l.garantia && <p className="text-[13px]"><b>Garantía:</b> {l.garantia}</p>}
      </section>
      <section className="tarjeta space-y-3 p-5 text-sm">
        <h3 className="font-extrabold text-violeta">Precio pedido por el proveedor (neto)</h3>
        <div>
          <Fila t="Por unidad">{l.neto_unidad_gs ? gs(l.neto_unidad_gs) : '—'}</Fila>
          <Fila t="Lote completo">{l.neto_completo_gs ? gs(l.neto_completo_gs) : '—'}</Fila>
          {l.precio_volumen.map((t) => <Fila key={t.desde} t={`Desde ${unidades(t.desde)}`}>{gs(t.neto_unidad_gs)} c/u</Fila>)}
          <Fila t="Preparación por pedido">{gs(l.costo_preparacion_gs)}</Fila>
          <Fila t="Compra mínima">{unidades(l.compra_minima)}</Fila>
          <Fila t="Máximo por comprador">{l.maximo_comprador ? unidades(l.maximo_comprador) : 'Sin máximo'}</Fila>
          <Fila t="Peso por unidad">{l.peso_unidad_kg ? `${String(l.peso_unidad_kg).replace('.', ',')} kg` : '—'}</Fila>
          <Fila t="Envío">{l.logistica.map(nombreLogistica).join(' · ')}</Fila>
        </div>
        <h3 className="pt-1 font-extrabold text-violeta">Condiciones de liquidación</h3>
        <ul className="list-inside list-disc text-carbon-600">
          {condicionesLote(l).map((c) => <li key={c}>{c}</li>)}
        </ul>
      </section>
    </div>
  );
}
