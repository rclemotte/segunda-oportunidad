'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ImagePlus, Loader2, X } from 'lucide-react';
import { crearClienteNavegador } from '@/lib/supabase/client';
import { comprimirImagen, idAleatorio } from '@/lib/imagen';
import { CATEGORIAS, MEDIDAS_ESPECIALES, tallesPara } from '@/lib/catalogo';
import { gs, parseGs } from '@/lib/format';
import { urlFoto } from '@/lib/storage';
import type { ProductoMayorista } from '@/lib/mayoristas';
import { Aviso } from '@/components/ui/Aviso';
import { guardarProductoMayorista } from './actions';

type Foto = { path: string; subiendo?: boolean; local?: string };
const fmt = (n: number) => (n ? n.toLocaleString('es-PY').replace(/,/g, '.') : '');

export function FormProducto({
  usuarioId,
  inicial,
  costo,
  proveedores,
}: {
  usuarioId: string;
  inicial?: ProductoMayorista;
  costo?: { proveedor_id: string | null; costo_proveedor_gs: number | null };
  proveedores: { id: string; nombre: string }[];
}) {
  const router = useRouter();
  const [fotos, setFotos] = useState<Foto[]>((inicial?.fotos ?? []).map((path) => ({ path })));
  const [titulo, setTitulo] = useState(inicial?.titulo ?? '');
  const [descripcion, setDescripcion] = useState(inicial?.descripcion ?? '');
  const [categoria, setCategoria] = useState(inicial?.categoria ?? 'mujer');
  const [talles, setTalles] = useState<string[]>(inicial?.talles ?? []);
  const [mayorista, setMayorista] = useState(inicial?.precio_mayorista_gs ?? 0);
  const [sugerido, setSugerido] = useState(inicial?.precio_sugerido_gs ?? 0);
  const [stock, setStock] = useState(String(inicial?.stock ?? 1));
  const [activo, setActivo] = useState(inicial?.activo ?? true);
  const [proveedor, setProveedor] = useState(costo?.proveedor_id ?? '');
  const [costoGs, setCostoGs] = useState(costo?.costo_proveedor_gs ?? 0);
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);

  async function agregarFotos(lista: FileList | null) {
    if (!lista) return;
    const archivos = Array.from(lista).slice(0, 6 - fotos.length);
    const supabase = crearClienteNavegador();
    const nuevas: Foto[] = archivos.map((a) => ({ path: `${usuarioId}/mayorista-${idAleatorio()}.jpg`, subiendo: true, local: URL.createObjectURL(a) }));
    setFotos((f) => [...f, ...nuevas]);
    await Promise.all(
      archivos.map(async (a, i) => {
        const destino = nuevas[i].path;
        const blob = await comprimirImagen(a);
        const { error } = await supabase.storage.from('prendas').upload(destino, blob, { contentType: 'image/jpeg', cacheControl: '31536000' });
        setFotos((f) => (error ? f.filter((x) => x.path !== destino) : f.map((x) => (x.path === destino ? { ...x, subiendo: false } : x))));
        if (error) setError('No pudimos subir una foto: ' + error.message);
      }),
    );
  }

  async function guardar() {
    setError('');
    if (!fotos.length) return setError('Subí al menos una foto.');
    if (fotos.some((f) => f.subiendo)) return setError('Esperá que terminen de subir las fotos.');
    if (titulo.trim().length < 3) return setError('Escribí un título.');
    if (mayorista < 1000) return setError('Poné el precio mayorista.');
    if (sugerido < mayorista) return setError('El precio sugerido no puede ser menor al mayorista.');
    setGuardando(true);
    const r = await guardarProductoMayorista({
      id: inicial?.id,
      titulo,
      descripcion,
      categoria,
      talles,
      fotos: fotos.map((f) => f.path),
      precioMayoristaGs: mayorista,
      precioSugeridoGs: sugerido,
      stock: Number(stock) || 0,
      activo,
      proveedorId: proveedor || null,
      costoProveedorGs: costoGs || null,
    });
    setGuardando(false);
    if (r.error) return setError(r.error);
    router.push('/admin/mayoristas');
    router.refresh();
  }

  const opcionesTalle = tallesPara(categoria);

  return (
    <div className="tarjeta max-w-3xl space-y-5 p-5">
      <div>
        <p className="etiqueta-campo">Fotos (hasta 6; los revendedores las pueden descargar)</p>
        <div className="flex flex-wrap gap-2">
          {fotos.map((f) => (
            <div key={f.path} className="relative h-28 w-24 overflow-hidden rounded-xl bg-lavanda">
              <img src={f.local ?? urlFoto(f.path)} alt="" className="h-full w-full object-cover" />
              {f.subiendo && <Loader2 className="absolute inset-0 m-auto h-6 w-6 animate-spin text-white" />}
              <button type="button" className="absolute right-1 top-1 rounded-full bg-white/90 p-1" onClick={() => setFotos((x) => x.filter((y) => y.path !== f.path))}>
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
          {fotos.length < 6 && (
            <label className="flex h-28 w-24 cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-violeta/30 text-[12px] text-violeta">
              <ImagePlus className="h-6 w-6" /> Agregar
              <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => agregarFotos(e.target.files)} />
            </label>
          )}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="sm:col-span-2">
          <span className="etiqueta-campo">Título</span>
          <input className="campo" maxLength={80} value={titulo} onChange={(e) => setTitulo(e.target.value)} />
        </label>
        <label className="sm:col-span-2">
          <span className="etiqueta-campo">Descripción (medidas, material, colores)</span>
          <textarea className="campo min-h-24 py-3" maxLength={1500} value={descripcion} onChange={(e) => setDescripcion(e.target.value)} />
        </label>
        <label>
          <span className="etiqueta-campo">Categoría</span>
          <select className="campo" value={categoria} onChange={(e) => { setCategoria(e.target.value); setTalles([]); }}>
            {CATEGORIAS.map((c) => <option key={c.slug} value={c.slug}>{c.nombre}</option>)}
          </select>
        </label>
        <label>
          <span className="etiqueta-campo">Stock (unidades)</span>
          <input className="campo" inputMode="numeric" value={stock} onChange={(e) => setStock(e.target.value.replace(/\D/g, ''))} />
        </label>
      </div>

      <div>
        <p className="etiqueta-campo">{MEDIDAS_ESPECIALES[categoria] ? `${MEDIDAS_ESPECIALES[categoria].titulo} disponible (opcional)` : 'Talles disponibles (ninguno = talle único)'}</p>
        <div className="flex flex-wrap gap-2">
          {opcionesTalle.map((t) => (
            <button key={t} type="button" className={`chip ${talles.includes(t) ? 'chip-activo' : ''}`} onClick={() => setTalles((x) => (x.includes(t) ? x.filter((y) => y !== t) : [...x, t]))}>
              {t}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <label>
          <span className="etiqueta-campo">Precio mayorista</span>
          <input className="campo font-bold" inputMode="numeric" value={fmt(mayorista)} onChange={(e) => setMayorista(parseGs(e.target.value))} />
        </label>
        <label>
          <span className="etiqueta-campo">Precio sugerido de venta</span>
          <input className="campo" inputMode="numeric" value={fmt(sugerido)} onChange={(e) => setSugerido(parseGs(e.target.value))} />
        </label>
        <div className="rounded-2xl bg-fondo p-3 text-sm">
          <p className="text-carbon-500">Gana el revendedor</p>
          <p className="font-extrabold text-ok">{gs(Math.max(0, sugerido - mayorista))}</p>
        </div>
      </div>

      <fieldset className="grid gap-3 rounded-2xl border border-carbon/10 p-4 sm:grid-cols-3">
        <legend className="px-1 text-[12px] font-bold text-carbon-500">Privado (solo admin)</legend>
        <label className="sm:col-span-2">
          <span className="etiqueta-campo">Proveedor</span>
          <select className="campo" value={proveedor} onChange={(e) => setProveedor(e.target.value)}>
            <option value="">Sin proveedor</option>
            {proveedores.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
          </select>
        </label>
        <label>
          <span className="etiqueta-campo">Costo del proveedor</span>
          <input className="campo" inputMode="numeric" value={fmt(costoGs)} onChange={(e) => setCostoGs(parseGs(e.target.value))} />
        </label>
        {costoGs > 0 && mayorista > 0 && (
          <p className="text-[13px] text-carbon-500 sm:col-span-3">Margen Pasamanos por unidad: <b className="text-violeta">{gs(mayorista - costoGs)}</b></p>
        )}
      </fieldset>

      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={activo} onChange={(e) => setActivo(e.target.checked)} /> Visible para revendedores
      </label>

      {error && <Aviso tipo="error">{error}</Aviso>}
      <button type="button" className="btn-acento h-12 w-full sm:w-auto sm:px-8" onClick={guardar} disabled={guardando}>
        {guardando && <Loader2 className="h-5 w-5 animate-spin" />} Guardar producto
      </button>
    </div>
  );
}
