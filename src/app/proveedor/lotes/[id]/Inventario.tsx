'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Download, FileSpreadsheet, Loader2, Plus, Trash2 } from 'lucide-react';
import { gs, parseGs } from '@/lib/format';
import { leerPlanilla } from '@/lib/hojaCalculo';
import { filasAInventario, type FilaInventario, type LoteItem } from '@/lib/lotes';
import { Aviso } from '@/components/ui/Aviso';
import { agregarItems, borrarItem } from '../../actions';

const VACIA: FilaInventario = { sku: '', marca: '', modelo: '', tipo: '', talle: '', color: '', condicion: '', cantidad: 1, neto_unidad_gs: null };

export function Inventario({ loteId, items, total, netoLote }: { loteId: string; items: LoteItem[]; total: number; netoLote: number }) {
  const router = useRouter();
  const [pendiente, start] = useTransition();
  const [previa, setPrevia] = useState<{ filas: FilaInventario[]; errores: string[]; archivo: string } | null>(null);
  const [fila, setFila] = useState<FilaInventario>(VACIA);
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');

  async function elegirArchivo(f: File | undefined) {
    setError('');
    setOk('');
    setPrevia(null);
    if (!f) return;
    try {
      const tabla = await leerPlanilla(f);
      const r = filasAInventario(tabla);
      if (!r.filas.length) return setError(r.errores[0] ?? 'No encontramos filas válidas.');
      setPrevia({ ...r, archivo: f.name });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No pudimos leer el archivo.');
    }
  }

  function importar(reemplazar: boolean) {
    if (!previa) return;
    if (reemplazar && total > 0 && !confirm(`Se borran las ${total} variantes cargadas y se reemplazan por las del archivo. ¿Seguimos?`)) return;
    start(async () => {
      const r = await agregarItems(loteId, previa.filas, reemplazar);
      if (r.error) setError(r.error);
      else {
        setOk(`Listo: se cargaron ${r.agregadas} variantes.`);
        setPrevia(null);
      }
      router.refresh();
    });
  }

  function agregarUna() {
    setError('');
    if (!fila.marca.trim() && !fila.modelo.trim() && !fila.sku.trim()) return setError('Poné al menos marca, modelo o código.');
    if (!(fila.cantidad >= 1)) return setError('La cantidad tiene que ser 1 o más.');
    start(async () => {
      const r = await agregarItems(loteId, [fila], false);
      if (r.error) setError(r.error);
      else setFila({ ...VACIA, marca: fila.marca, tipo: fila.tipo, condicion: fila.condicion });
      router.refresh();
    });
  }

  const unidadesPrevia = previa?.filas.reduce((a, f) => a + f.cantidad, 0) ?? 0;
  const set = (k: keyof FilaInventario) => (e: React.ChangeEvent<HTMLInputElement>) => setFila({ ...fila, [k]: e.target.value });

  return (
    <section className="space-y-3">
      <div className="tarjeta space-y-3 p-5 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-extrabold text-violeta">Inventario · {total.toLocaleString('es-PY')} variantes</h2>
          <a href="/proveedor/plantilla" className="btn-secundario h-10 px-3 text-[13px]"><Download className="h-4 w-4" /> Bajar plantilla</a>
        </div>
        <p className="text-carbon-500">
          Subí un Excel (.xlsx) o CSV con las columnas <b>sku</b>, <b>marca</b>, <b>modelo</b>, <b>tipo</b>, <b>talle</b>, <b>color</b>, <b>condicion</b>, <b>cantidad</b> y, si una variante tiene precio distinto, <b>precio_neto</b>.
          Solo &quot;cantidad&quot; y una de marca / modelo / sku son obligatorias.
        </p>
        <label className="flex cursor-pointer items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-violeta/30 p-5 font-bold text-violeta">
          <FileSpreadsheet className="h-5 w-5" /> Elegir archivo Excel o CSV
          <input type="file" accept=".xlsx,.csv,.txt,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="hidden" onChange={(e) => { elegirArchivo(e.target.files?.[0]); e.target.value = ''; }} />
        </label>
        {previa && (
          <div className="space-y-2 rounded-2xl bg-fondo p-4">
            <p><b>{previa.archivo}</b>: {previa.filas.length.toLocaleString('es-PY')} variantes, {unidadesPrevia.toLocaleString('es-PY')} unidades.</p>
            {previa.errores.length > 0 && (
              <Aviso tipo="alerta">
                {previa.errores.length} filas no se van a cargar:
                <ul className="mt-1 list-inside list-disc">{previa.errores.slice(0, 5).map((e) => <li key={e}>{e}</li>)}</ul>
                {previa.errores.length > 5 && <span>y {previa.errores.length - 5} más.</span>}
              </Aviso>
            )}
            <div className="flex flex-wrap gap-2">
              <button className="btn-primario h-10 px-4 text-sm" disabled={pendiente} onClick={() => importar(false)}>
                {pendiente && <Loader2 className="h-4 w-4 animate-spin" />} Agregar al inventario
              </button>
              {total > 0 && <button className="btn-secundario h-10 px-4 text-sm" disabled={pendiente} onClick={() => importar(true)}>Reemplazar todo</button>}
              <button className="h-10 px-3 text-sm text-carbon-500" onClick={() => setPrevia(null)}>Cancelar</button>
            </div>
          </div>
        )}
        {error && <Aviso tipo="error">{error}</Aviso>}
        {ok && <Aviso tipo="ok">{ok}</Aviso>}
      </div>

      <div className="tarjeta overflow-x-auto">
        <table className="w-full min-w-[860px] text-sm">
          <thead className="text-left text-[12px] text-carbon-500">
            <tr className="border-b border-carbon/10">
              <th className="p-2">SKU</th><th className="p-2">Marca</th><th className="p-2">Modelo</th><th className="p-2">Tipo</th><th className="p-2">Talle</th>
              <th className="p-2">Color</th><th className="p-2">Condición</th><th className="p-2 text-right">Cant.</th><th className="p-2 text-right">Neto c/u</th><th className="p-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-carbon/5">
            <tr className="bg-lavanda/40">
              <td className="p-1"><input className="campo h-9 w-24 text-[13px]" placeholder="Código" value={fila.sku} onChange={set('sku')} /></td>
              <td className="p-1"><input className="campo h-9 w-28 text-[13px]" placeholder="Marca" value={fila.marca} onChange={set('marca')} /></td>
              <td className="p-1"><input className="campo h-9 w-32 text-[13px]" placeholder="Modelo" value={fila.modelo} onChange={set('modelo')} /></td>
              <td className="p-1"><input className="campo h-9 w-24 text-[13px]" placeholder="Remera…" value={fila.tipo} onChange={set('tipo')} /></td>
              <td className="p-1"><input className="campo h-9 w-16 text-[13px]" placeholder="M" value={fila.talle} onChange={set('talle')} /></td>
              <td className="p-1"><input className="campo h-9 w-24 text-[13px]" placeholder="Color" value={fila.color} onChange={set('color')} /></td>
              <td className="p-1"><input className="campo h-9 w-28 text-[13px]" placeholder="Nuevo…" value={fila.condicion} onChange={set('condicion')} /></td>
              <td className="p-1"><input className="campo h-9 w-16 text-right text-[13px]" inputMode="numeric" value={fila.cantidad || ''} onChange={(e) => setFila({ ...fila, cantidad: Number(e.target.value.replace(/\D/g, '')) })} /></td>
              <td className="p-1"><input className="campo h-9 w-24 text-right text-[13px]" inputMode="numeric" placeholder={gs(netoLote)} value={fila.neto_unidad_gs ? fila.neto_unidad_gs.toLocaleString('es-PY').replace(/,/g, '.') : ''} onChange={(e) => setFila({ ...fila, neto_unidad_gs: parseGs(e.target.value) || null })} /></td>
              <td className="p-1"><button className="btn-primario h-9 px-3 text-[13px]" disabled={pendiente} onClick={agregarUna}><Plus className="h-4 w-4" /></button></td>
            </tr>
            {items.map((i) => (
              <tr key={i.id}>
                <td className="p-2 text-carbon-500">{i.sku || '—'}</td><td className="p-2">{i.marca}</td><td className="p-2">{i.modelo}</td><td className="p-2">{i.tipo}</td>
                <td className="p-2">{i.talle}</td><td className="p-2">{i.color}</td><td className="p-2">{i.condicion}</td>
                <td className="p-2 text-right font-bold">{i.cantidad}</td>
                <td className="p-2 text-right">{gs(i.neto_unidad_gs ?? netoLote)}</td>
                <td className="p-2 text-right">
                  <button aria-label="Borrar" className="p-1.5 text-error" disabled={pendiente} onClick={() => start(async () => { const r = await borrarItem(loteId, i.id); if (r.error) setError(r.error); router.refresh(); })}>
                    <Trash2 className="h-4 w-4" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {total > items.length && <p className="p-3 text-[12px] text-carbon-500">Mostrando las primeras {items.length} de {total.toLocaleString('es-PY')} variantes.</p>}
      </div>
    </section>
  );
}
