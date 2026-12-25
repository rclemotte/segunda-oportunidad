'use client';

import { useState } from 'react';
import { CATEGORIAS, COLORES, GENEROS_CALZADO, MEDIDAS_ESPECIALES, SISTEMAS_CALZADO, TALLES_LETRA, TALLES_NUMERO, pideGenero, talleValido, tallesPara, tiposPara, textoTalle } from '@/lib/catalogo';
import { CampoMarca } from '@/components/CampoMarca';
import { gs } from '@/lib/format';
import { Aviso } from '@/components/ui/Aviso';
import { CampoGs } from '@/components/ui/CampoGs';
import { Chips } from '@/components/ui/Selectores';

/** `cantidades` va por "talle|color" */
export type ProductoNuevo = { titulo: string; categoria: string; tipo: string; genero: string; marca: string; sku: string; costo: number; precio: number; colores: string[]; talles: string[]; cantidades: Record<string, number> };
export const PRODUCTO_VACIO: ProductoNuevo = { titulo: '', categoria: '', tipo: '', genero: '', marca: '', sku: '', costo: 0, precio: 0, colores: [], talles: [], cantidades: {} };
export const unidadesDe = (n: ProductoNuevo) => Object.values(n.cantidades).reduce((s, c) => s + c, 0);

export function FormProductoNuevo({ inicial, guardar }: { inicial: ProductoNuevo; guardar: (n: ProductoNuevo) => void }) {
  const [d, setD] = useState(inicial);
  const [numeracion, setNumeracion] = useState(() => (inicial.categoria === 'calzados' ? inicial.talles[0]?.split(' ')[0] ?? 'EUR' : inicial.talles.some((t) => TALLES_NUMERO.includes(t)) ? 'numeros' : 'letras'));
  const [otroColor, setOtroColor] = useState('');
  const [error, setError] = useState('');
  const poner = (c: Partial<ProductoNuevo>) => setD((x) => ({ ...x, ...c }));
  const calzado = d.categoria === 'calzados';
  const medida = MEDIDAS_ESPECIALES[d.categoria];
  const base = tallesPara(d.categoria);
  const todos = medida ? [...base, medida.sinMedida.valor] : base;
  const ropa = todos.includes('XXS');
  const opciones = calzado ? SISTEMAS_CALZADO.find((s) => s.codigo === numeracion)?.talles ?? [] : ropa ? (numeracion === 'numeros' ? TALLES_NUMERO : [...TALLES_LETRA, 'Único']) : todos;
  const colores = d.colores.length ? d.colores : [''];
  const talles = todos.filter((t) => d.talles.includes(t));

  /** Cantidades solo de lo que sigue elegido */
  const limpiar = (n: ProductoNuevo): ProductoNuevo => {
    const cs = n.colores.length ? n.colores : [''];
    return { ...n, cantidades: Object.fromEntries(Object.entries(n.cantidades).filter(([k, c]) => { const [t, col] = k.split('|'); return c > 0 && n.talles.includes(t) && cs.includes(col); })) };
  };
  const categoria = (slug: string) => {
    const ts = tallesPara(slug);
    setNumeracion(slug === 'calzados' ? 'EUR' : 'letras');
    poner({ categoria: slug, tipo: tiposPara(slug).some((t) => t.valor === d.tipo) ? d.tipo : MEDIDAS_ESPECIALES[slug] ? tiposPara(slug)[0].valor : '', genero: '', ...(slug === 'perfumes' ? { colores: [] } : {}), talles: ts.length === 1 ? [...ts] : d.talles.filter((t) => talleValido(slug, t)) });
  };
  const alternar = (campo: 'talles' | 'colores', v: string) => poner({ [campo]: d[campo].includes(v) ? d[campo].filter((x) => x !== v) : [...d[campo], v] });
  const sumarColor = () => {
    const c = otroColor.replace(/\|/g, ' ').trim();
    if (c && !d.colores.some((x) => x.toLowerCase() === c.toLowerCase())) poner({ colores: [...d.colores, c] });
    setOtroColor('');
  };

  const listo = () => {
    const n = limpiar(d);
    if (n.titulo.trim().length < 3) return setError('Escribí el nombre del producto.');
    if (!n.categoria) return setError('Elegí la categoría.');
    if (!n.tipo) return setError('Elegí qué tipo de producto es.');
    if (pideGenero(n.categoria) && !n.genero) return setError('Elegí para quién es.');
    if (n.categoria === 'perfumes' && !n.marca.trim()) return setError('Escribí la marca del perfume.');
    if (!unidadesDe(n)) return setError(medida ? 'Elegí los tamaños y poné cuántas unidades compraste.' : 'Elegí los talles y poné cuántas unidades compraste.');
    if (!n.costo) return setError('Poné cuánto te costó cada unidad.');
    if (n.precio < 5000) return setError('El precio de venta mínimo es Gs. 5.000.');
    guardar(n);
  };

  const n = limpiar(d);
  return (
    <div className="space-y-4">
      <label className="block"><span className="etiqueta-campo">Nombre</span><input className="campo text-[16px]" value={d.titulo} maxLength={80} onChange={(e) => poner({ titulo: e.target.value })} placeholder="Ej. Remera básica de algodón" /></label>
      <div><span className="etiqueta-campo -mb-1">Categoría</span><Chips etiqueta="Categoría" opciones={CATEGORIAS.map((c) => ({ v: c.slug, label: c.nombre }))} valor={d.categoria} elegir={categoria} /></div>
      {d.categoria && (
        <>
          <label className="block">
            <span className="etiqueta-campo">¿Qué es?</span>
            <select className="campo text-[16px]" value={d.tipo} onChange={(e) => poner({ tipo: e.target.value })}>
              <option value="" disabled>Elegí el tipo</option>
              {tiposPara(d.categoria).map((t) => <option key={t.valor} value={t.valor}>{t.nombre}</option>)}
            </select>
          </label>
          {pideGenero(d.categoria) && <div><span className="etiqueta-campo -mb-1">¿Para quién es?</span><Chips etiqueta="Para quién es" opciones={GENEROS_CALZADO.map((g) => ({ v: g.valor, label: g.nombre }))} valor={d.genero} elegir={(genero) => poner({ genero })} /></div>}

          {d.categoria !== 'perfumes' && (
            <div>
              <span className="etiqueta-campo -mb-1">Colores (opcional)</span>
              <div className="mt-2.5 flex flex-wrap gap-1.5" role="group" aria-label="Colores">
                {[...COLORES.map((c) => c.nombre as string), ...d.colores.filter((c) => !COLORES.some((x) => x.nombre === c))].map((c) => (
                  <button key={c} type="button" aria-pressed={d.colores.includes(c)} className={`chip h-10 px-3 text-[13px] ${d.colores.includes(c) ? 'chip-activo' : ''}`} onClick={() => alternar('colores', c)}>{c}</button>
                ))}
                <input className="h-10 w-32 rounded-full border border-violeta-200 bg-white px-3 text-[16px] outline-none focus:border-violeta" value={otroColor} maxLength={30} onChange={(e) => setOtroColor(e.target.value)} onBlur={sumarColor} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); sumarColor(); } }} placeholder="Otro color" aria-label="Otro color" />
              </div>
            </div>
          )}

          {todos.length > 1 && (
            <div>
              <span className="etiqueta-campo -mb-1">{medida ? `${medida.titulo} (${medida.unidad})` : 'Talles que compraste'}</span>
              {calzado && <Chips etiqueta="Numeración" opciones={SISTEMAS_CALZADO.map((s) => ({ v: s.codigo, label: s.nombre }))} valor={numeracion} elegir={setNumeracion} />}
              {ropa && <Chips etiqueta="Tipo de talle" opciones={[{ v: 'letras', label: 'Por letra' }, { v: 'numeros', label: 'Por número' }]} valor={numeracion} elegir={setNumeracion} />}
              <div className="mt-2.5 grid grid-cols-5 gap-1.5" role="group" aria-label="Talles">
                {opciones.map((t) => (
                  <button key={t} type="button" aria-pressed={d.talles.includes(t)} onClick={() => alternar('talles', t)} className={`h-11 min-w-0 rounded-xl border text-[13.5px] font-bold ${d.talles.includes(t) ? 'border-violeta bg-violeta text-white' : 'border-violeta-200 bg-white text-tinta'}`}>{calzado ? t.replace(/^\S+ /, '') : medida ? (t === medida.sinMedida.valor ? medida.sinMedida.nombre : t.replace(/ .*/, '')) : t}</button>
                ))}
              </div>
            </div>
          )}

          {talles.length > 0 && (
            <div>
              <span className="etiqueta-campo">Cuántas unidades</span>
              <div className="space-y-3 rounded-2xl bg-lila/60 p-3">
                {colores.map((c) => (
                  <div key={c || 'sin'} role="group" aria-label={c || 'Unidades'}>
                    {c && <p className="mb-1.5 text-[13px] font-bold text-tinta">{c}</p>}
                    <div className="grid grid-cols-4 gap-1.5">
                      {talles.map((t) => (
                        <label key={t} className="min-w-0 text-center">
                          <span className="block text-[11.5px] text-carbon-500">{medida && t === medida.sinMedida.valor ? medida.sinMedida.nombre : t}</span>
                          <input className="h-11 w-full min-w-0 rounded-xl border border-violeta-200 bg-white text-center text-[16px] font-bold outline-none focus:border-violeta" inputMode="numeric" placeholder="0" aria-label={`${textoTalle(t)}${c && `, ${c}`}`}
                            value={d.cantidades[`${t}|${c}`] || ''} onChange={(e) => poner({ cantidades: { ...d.cantidades, [`${t}|${c}`]: Math.min(99999, Number(e.target.value.replace(/\D/g, '')) || 0) } })} />
                        </label>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div>
            <div className="grid grid-cols-2 gap-2">
              <label className="min-w-0"><span className="etiqueta-campo">Costo por unidad</span><CampoGs valor={d.costo} cambiar={(costo) => poner({ costo })} className="campo min-w-0 text-[16px]" /></label>
              <label className="min-w-0"><span className="etiqueta-campo">Precio de venta</span><CampoGs valor={d.precio} cambiar={(precio) => poner({ precio })} className="campo min-w-0 text-[16px]" /></label>
            </div>
            <Margen costo={d.costo} precio={d.precio} />
          </div>
          <CampoMarca categoria={d.categoria} valor={d.marca} cambiar={(marca) => poner({ marca })} etiqueta={d.categoria === 'perfumes' ? 'Marca' : 'Marca (opcional)'} maximo={40} />
          <div>
            <label className="block min-w-0"><span className="etiqueta-campo">SKU (opcional)</span><input className="campo min-w-0 text-[16px]" value={d.sku} maxLength={20} onChange={(e) => poner({ sku: e.target.value })} placeholder="REM-01" /></label>
          </div>
          <p className="text-[12px] text-carbon-500">Entra a tu inventario sin publicar. Cuando le cargues fotos se ve en Pasamanos.</p>
        </>
      )}
      {error && <Aviso tipo="error">{error}</Aviso>}
      <button type="button" className="btn-primario w-full" onClick={listo}>{unidadesDe(n) ? `Agregar ${unidadesDe(n)} unid. por ${gs(unidadesDe(n) * n.costo)}` : 'Agregar a la compra'}</button>
    </div>
  );
}

export function Margen({ costo, precio }: { costo: number; precio: number }) {
  if (!costo || !precio) return null;
  const gana = precio - costo;
  return <p className={`mt-1.5 text-[12px] ${gana > 0 ? 'text-carbon-500' : 'font-bold text-error'}`}>{gana > 0 ? <>Ganás <b className="text-ok">{gs(gana)}</b> por unidad ({Math.round((gana / precio) * 100)}% del precio)</> : 'Con este precio no ganás'}</p>;
}
