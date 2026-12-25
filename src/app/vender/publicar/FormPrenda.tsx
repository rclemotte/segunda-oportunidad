'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AlertTriangle, Boxes, Check, ImagePlus, Loader2, Sparkles, X } from 'lucide-react';
import { crearClienteNavegador } from '@/lib/supabase/client';
import { comprimirImagen, idAleatorio } from '@/lib/imagen';
import { precargarModeracion, revisarFoto } from '@/lib/moderacion';
import { CATEGORIAS, GENEROS_CALZADO, MEDIDAS_ESPECIALES, ORIGENES_PRENDA, SIN_DETALLES, SISTEMAS_CALZADO, TALLES_NUMERO, TALLES_ROPA, detallesPara, esOrigenNuevo, estadosPara, pideGenero, sistemaDeTalle, talleValido, tallesPara, tiposPara } from '@/lib/catalogo';
import { gs, parseGs } from '@/lib/format';
import { urlFoto } from '@/lib/storage';
import { CampoMarca } from '@/components/CampoMarca';
import { Aviso } from '@/components/ui/Aviso';
import { guardarPrenda, type DatosPrenda } from './actions';

/** `dudosa`: no parece ropa · `revisar`: posible contenido inapropiado. Las dos dejan la publicación en revisión. */
type Foto = { path: string; subiendo?: boolean; local?: string; dudosa?: boolean; revisar?: boolean; motivo?: string };

// Fotos livianas para la web: lado mayor 1280 px, JPEG al 75% (suele quedar en 150–300 KB)
const LADO_FOTO = 1280;
const CALIDAD_FOTO = 0.75;
// Fotos ya subidas que pesan más que esto se vuelven a comprimir al guardar cambios
const PESO_MAX_GUARDADA = 600 * 1024;

export function FormPrenda({
  usuarioId,
  comisionPct,
  inventario = false,
  nombrePlan,
  inicial,
  modoAdmin = false,
}: {
  usuarioId: string;
  comisionPct: number;
  /** El plan incluye inventario: se muestran stock, SKU y costo */
  inventario?: boolean;
  nombrePlan?: string;
  inicial?: DatosPrenda;
  /** Lo edita el admin: sin SKU/costo (privados del vendedor) y vuelve a Admin → Prendas */
  modoAdmin?: boolean;
}) {
  const router = useRouter();
  const [fotos, setFotos] = useState<Foto[]>((inicial?.fotos ?? []).map((path) => ({ path })));
  const [titulo, setTitulo] = useState(inicial?.titulo ?? '');
  const [categoria, setCategoria] = useState(inicial?.categoria ?? 'mujer');
  const [tipo, setTipo] = useState(inicial?.tipo ?? '');
  const [genero, setGenero] = useState(inicial?.genero ?? '');
  const [talle, setTalle] = useState(inicial?.talle ?? '');
  const [sistema, setSistema] = useState(sistemaDeTalle(inicial?.talle) ?? 'US');
  const [escribeMedida, setEscribeMedida] = useState(false);
  const [origen, setOrigen] = useState(inicial?.origen ?? '');
  const [estado, setEstado] = useState(inicial?.estadoPrenda ?? '');
  const [detalles, setDetalles] = useState<string[]>(inicial?.detalles ?? []);
  const [detallesNota, setDetallesNota] = useState(inicial?.detallesNota ?? '');
  const [marca, setMarca] = useState(inicial?.marca ?? '');
  const [color, setColor] = useState(inicial?.color ?? '');
  const [descripcion, setDescripcion] = useState(inicial?.descripcion ?? '');
  const [precio, setPrecio] = useState(inicial?.precioGs ? String(inicial.precioGs) : '');
  const [precioOriginal, setPrecioOriginal] = useState(inicial?.precioOriginalGs ? String(inicial.precioOriginalGs) : '');
  // Descuento individual (0033): el vendedor lo prende y apaga cuando quiera
  const [descuentoPct, setDescuentoPct] = useState(inicial?.descuentoPct ? String(inicial.descuentoPct) : '');
  const [descuentoActivo, setDescuentoActivo] = useState(!!inicial?.descuentoActivo);
  const [multiplica, setMultiplica] = useState(inicial?.multiplica !== false);
  const [stock, setStock] = useState(String(inicial?.stock ?? 1));
  const [sku, setSku] = useState(inicial?.sku ?? '');
  const [costo, setCosto] = useState(inicial?.costoGs ? String(inicial.costoGs) : '');
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);

  // Baja los modelos de revisión de fotos mientras el vendedor completa el formulario
  useEffect(() => precargarModeracion(), []);

  const precioLista = parseGs(precio);
  const pctNum = Math.min(90, Math.max(0, parseInt(descuentoPct, 10) || 0));
  const conDescuento = descuentoActivo && pctNum > 0;
  // Precio de venta: con el descuento individual aplicado
  const precioNum = conDescuento ? Math.round((precioLista * (100 - pctNum)) / 100) : precioLista;
  const recibe = Math.max(0, precioNum - Math.round((precioNum * comisionPct) / 100));
  const costoNum = parseGs(costo);
  const stockNum = Math.max(0, parseInt(stock, 10) || 0);
  const talles = categoria === 'calzados' ? [...(SISTEMAS_CALZADO.find((x) => x.codigo === sistema)?.talles ?? [])] : tallesPara(categoria);
  // Ropa de adulto: letras y números van en dos grupos para encontrar el talle más rápido
  const conNumeros = talles === TALLES_ROPA;
  const tallesPrincipales = conNumeros ? talles.filter((t) => !TALLES_NUMERO.includes(t)) : talles;
  const nuevo = esOrigenNuevo(origen);
  const estados = estadosPara(categoria).filter((e) => !nuevo || e.valor.startsWith('nuevo_'));
  const medida = MEDIDAS_ESPECIALES[categoria];
  // Perfumes y relojes: un tamaño que no está en la lista se escribe a mano
  const otraMedida = !!medida && !!talle && talle !== medida.sinMedida.valor && !medida.opciones.includes(talle);
  const nombreCosa = categoria === 'perfumes' ? 'el perfume' : categoria === 'relojes' ? 'el reloj' : 'la prenda';
  const ayudaOrigen = ORIGENES_PRENDA.find((o) => o.valor === origen)?.ayuda;
  const subiendo = fotos.some((f) => f.subiendo);
  const opcionesDetalle = detallesPara(categoria);
  const sinDetalles = detalles.includes(SIN_DETALLES);
  const ayudaEstado = estadosPara(categoria).find((e) => e.valor === estado)?.ayuda;

  function alternarDetalle(valor: string) {
    if (valor === SIN_DETALLES) return setDetalles(sinDetalles ? [] : [SIN_DETALLES]);
    setDetalles((d) => {
      const sinMarca = d.filter((x) => x !== SIN_DETALLES);
      return sinMarca.includes(valor) ? sinMarca.filter((x) => x !== valor) : [...sinMarca, valor];
    });
  }

  function cambiarOrigen(valor: string) {
    setOrigen(valor);
    // Lo nuevo (outlet, liquidación…) solo puede estar "nuevo con/sin etiqueta"
    if (esOrigenNuevo(valor) && !estado.startsWith('nuevo_')) setEstado('nuevo_etiqueta');
  }

  function cambiarCategoria(slug: string) {
    setCategoria(slug);
    if (!talleValido(slug, talle)) setTalle('');
    setEscribeMedida(false);
    // En Perfumes y Relojes arranca con el tipo más común elegido
    if (!tiposPara(slug).some((t) => t.valor === tipo)) setTipo(MEDIDAS_ESPECIALES[slug] ? tiposPara(slug)[0].valor : '');
    // Saca los detalles que no aplican a la nueva categoría (p. ej. "suela gastada" fuera de calzados)
    const validos = new Set<string>([SIN_DETALLES, ...detallesPara(slug).map((d) => d.valor)]);
    setDetalles((d) => d.filter((x) => validos.has(x)));
  }

  async function agregarFotos(lista: FileList | null) {
    if (!lista) return;
    const archivos = Array.from(lista).slice(0, 6 - fotos.length);
    const supabase = crearClienteNavegador();
    const nuevas: Foto[] = archivos.map((a) => ({ path: `${usuarioId}/${idAleatorio()}.jpg`, subiendo: true, local: URL.createObjectURL(a) }));
    setFotos((f) => [...f, ...nuevas]);
    await Promise.all(
      archivos.map(async (a, i) => {
        const destino = nuevas[i].path;
        const blob = await comprimirImagen(a, LADO_FOTO, CALIDAD_FOTO);
        const r = await revisarFoto(blob);
        if (r.bloquear) {
          setFotos((f) => f.filter((x) => x.path !== destino));
          setError(`${r.motivo} En Pasamanos solo se publican fotos de ropa, calzado, accesorios, perfumes y relojes, sin desnudos ni contenido sexual.`);
          return;
        }
        const { error } = await supabase.storage.from('prendas').upload(destino, blob, { contentType: 'image/jpeg', cacheControl: '31536000' });
        setFotos((f) =>
          error
            ? f.filter((x) => x.path !== destino)
            : f.map((x) => (x.path === destino ? { ...x, subiendo: false, dudosa: r.noPrenda, revisar: r.revisar, motivo: r.motivo } : x)),
        );
        if (error) setError('No pudimos subir una foto: ' + error.message);
      }),
    );
  }

  /**
   * Fotos que ya estaban subidas y pesan mucho (de antes de la compresión, o subidas sin comprimir):
   * se bajan, se comprimen y se suben de nuevo. Si algo falla, queda la foto original.
   */
  async function aligerarFotos(): Promise<{ paths: string[]; viejas: string[] }> {
    const supabase = crearClienteNavegador();
    const viejas: string[] = [];
    const paths = await Promise.all(
      fotos.map(async (f) => {
        if (f.local || f.subiendo || f.path.startsWith('http')) return f.path;
        try {
          const cab = await fetch(urlFoto(f.path), { method: 'HEAD', cache: 'no-store' });
          if (Number(cab.headers.get('content-length')) <= PESO_MAX_GUARDADA) return f.path;
          const res = await fetch(urlFoto(f.path), { cache: 'no-store' });
          if (!res.ok) return f.path;
          const original = await res.blob();
          const blob = await comprimirImagen(new File([original], 'foto.jpg', { type: original.type || 'image/jpeg' }), LADO_FOTO, CALIDAD_FOTO);
          if (blob.size >= original.size) return f.path;
          const destino = `${usuarioId}/${idAleatorio()}.jpg`;
          const { error } = await supabase.storage.from('prendas').upload(destino, blob, { contentType: 'image/jpeg', cacheControl: '31536000' });
          if (error) return f.path;
          viejas.push(f.path);
          return destino;
        } catch {
          return f.path;
        }
      }),
    );
    return { paths, viejas };
  }

  async function publicar() {
    setError('');
    if (!fotos.length) return setError('Subí al menos una foto.');
    if (!titulo.trim()) return setError('Escribí un título.');
    if (!tipo) return setError('Elegí qué tipo de producto es.');
    if (pideGenero(categoria) && !genero) return setError('Contanos para quién es: mujer, hombre, unisex o niños.');
    if (!talle || !(medida ? talleValido(categoria, talle) : true)) {
      return setError(medida ? `Elegí el tamaño en ${medida.unidad}, entre ${medida.min} y ${medida.max}.` : 'Elegí el talle.');
    }
    if (!origen) return setError('Contanos si es nuevo, outlet, liquidación o de segunda mano.');
    if (!estado) return setError('Elegí el estado.');
    if (!detalles.length) return setError(`Contanos si ${nombreCosa} tiene algún detalle, o marcá "Sin detalles".`);
    if (categoria === 'perfumes' && !marca.trim()) return setError('Escribí la marca del perfume.');
    if (precioLista < 5000) return setError('Poné un precio (mínimo Gs. 5.000).');
    if (precioNum < 5000) return setError('Con el descuento el precio queda por debajo de Gs. 5.000.');
    if (!inicial?.id && stockNum < 1) return setError('Cargá al menos una unidad en stock.');
    const dudosas = fotos.filter((f) => f.dudosa || f.revisar);
    if (
      fotos.some((f) => f.dudosa) &&
      !window.confirm('Alguna foto no parece ropa, calzado, accesorio, perfume o reloj. Si es tu producto, la publicamos después de revisarla (suele ser en el día). ¿Seguir?')
    ) {
      return;
    }
    setGuardando(true);
    const { paths, viejas } = inicial?.id ? await aligerarFotos() : { paths: fotos.map((f) => f.path), viejas: [] as string[] };
    const r = await guardarPrenda({
      id: inicial?.id,
      titulo,
      descripcion,
      categoria,
      tipo,
      genero: pideGenero(categoria) ? genero : '',
      talle,
      marca,
      color,
      origen,
      estadoPrenda: estado,
      detalles,
      detallesNota,
      precioGs: precioLista,
      precioOriginalGs: parseGs(precioOriginal) || null,
      descuentoPct: pctNum,
      descuentoActivo: conDescuento,
      multiplica,
      fotos: paths,
      revisarFotos: dudosas.length > 0,
      motivoRevision: dudosas.map((f) => f.motivo).filter(Boolean)[0] ?? '',
      stock: inventario ? stockNum : inicial?.stock ?? 1,
      ...(inventario && !modoAdmin ? { sku, costoGs: costoNum || null } : {}),
    });
    if (!r.ok) {
      // Las fotos ya achicadas quedan en el formulario para no repetir el trabajo al reintentar
      if (viejas.length) setFotos((f) => f.map((x, i) => ({ ...x, path: paths[i] ?? x.path })));
      setError(r.error);
      setGuardando(false);
      return;
    }
    // Borra las versiones pesadas (si no se puede, por ejemplo siendo admin, quedan sin uso)
    if (viejas.length) crearClienteNavegador().storage.from('prendas').remove(viejas).catch(() => {});
    router.push(modoAdmin ? '/admin/prendas?editada=1' : r.enRevision ? '/vender/prendas?revision=1' : `/prenda/${r.id}`);
    router.refresh();
  }

  return (
    <div className="space-y-5">
      <section className="tarjeta p-5">
        <p className="etiqueta-campo">Fotos ({fotos.length}/6) · la primera es la portada</p>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
          {fotos.map((f, i) => (
            <div key={f.path} className="relative aspect-[4/5] overflow-hidden rounded-xl bg-lavanda">
              <img src={f.local ?? urlFoto(f.path)} alt="" className={`h-full w-full object-cover ${f.subiendo ? 'opacity-50' : ''}`} />
              {f.subiendo && <Loader2 className="absolute inset-0 m-auto h-6 w-6 animate-spin text-violeta" />}
              {(f.dudosa || f.revisar) && (
                <span className="absolute inset-x-1 top-8 flex items-center gap-1 rounded-lg bg-alerta-bg px-1.5 py-1 text-[10px] font-bold leading-tight text-alerta">
                  <AlertTriangle className="h-3 w-3 shrink-0" /> {f.dudosa ? '¿Es el producto?' : 'Se revisa'}
                </span>
              )}
              {i === 0 && <span className="absolute bottom-1 left-1 rounded-full bg-violeta px-2 py-0.5 text-[10px] font-bold text-white">Portada</span>}
              <button type="button" onClick={() => setFotos(fotos.filter((x) => x.path !== f.path))} className="absolute right-1 top-1 grid h-6 w-6 place-items-center rounded-full bg-white/90" aria-label="Quitar foto">
                <X className="h-3.5 w-3.5" />
              </button>
              {i > 0 && !f.subiendo && (
                <button type="button" onClick={() => setFotos([f, ...fotos.filter((x) => x.path !== f.path)])} className="absolute bottom-1 left-1 rounded-full bg-white/90 px-2 py-0.5 text-[10px] font-bold text-violeta">
                  Portada
                </button>
              )}
            </div>
          ))}
          {fotos.length < 6 && (
            <label className="flex aspect-[4/5] cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-violeta/40 bg-lavanda/40 text-violeta">
              <ImagePlus className="h-6 w-6" />
              <span className="text-[12px] font-bold">Agregar</span>
              <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => agregarFotos(e.target.files)} />
            </label>
          )}
        </div>
        <p className="mt-2 text-[12px] text-carbon-500">Con luz natural, de frente, dorso, etiqueta y algún detalle o defecto. Solo fotos del producto: no se publican desnudos ni imágenes que no sean ropa, calzado, accesorios, perfumes o relojes.</p>
      </section>

      <section className="tarjeta space-y-4 p-5">
        <label className="block">
          <span className="etiqueta-campo">Título</span>
          <input className="campo" value={titulo} onChange={(e) => setTitulo(e.target.value)} maxLength={80} placeholder={categoria === 'perfumes' ? 'Ej. Khamrah Eau de Parfum' : categoria === 'relojes' ? 'Ej. Reloj con malla de acero' : 'Ej. Campera de jean clásica'} />
        </label>

        <Grupo titulo="Categoría">
          {CATEGORIAS.map((c) => (
            <Chip key={c.slug} activo={categoria === c.slug} onClick={() => cambiarCategoria(c.slug)}>{c.nombre}</Chip>
          ))}
        </Grupo>
        <label className="block">
          <span className="etiqueta-campo">¿Qué es?</span>
          <select className="campo" value={tipo} onChange={(e) => setTipo(e.target.value)}>
            <option value="" disabled>Elegí el tipo de producto</option>
            {tiposPara(categoria).map((t) => (
              <option key={t.valor} value={t.valor}>{t.nombre}</option>
            ))}
          </select>
          <span className="mt-1 block text-[12px] text-carbon-500">Así te encuentran los que filtran por {medida ? 'tipo de producto.' : 'remeras, jeans, championes…'}</span>
        </label>
        {medida && <CampoMarca categoria={categoria} valor={marca} cambiar={setMarca} etiqueta={categoria === 'perfumes' ? 'Marca' : 'Marca (opcional)'} />}
        {pideGenero(categoria) && (
          <Grupo titulo="¿Para quién es?">
            {GENEROS_CALZADO.map((g) => (
              <Chip key={g.valor} activo={genero === g.valor} onClick={() => setGenero(g.valor)}>{g.nombre}</Chip>
            ))}
          </Grupo>
        )}
        {categoria === 'calzados' && (
          <div>
            <p className="etiqueta-campo">Numeración</p>
            <div className="inline-flex rounded-full bg-lavanda p-1">
              {SISTEMAS_CALZADO.map((x) => (
                <button
                  key={x.codigo}
                  type="button"
                  title={x.ayuda}
                  onClick={() => setSistema(x.codigo)}
                  className={`rounded-full px-4 py-1.5 text-sm font-bold ${sistema === x.codigo ? 'bg-violeta text-white' : 'text-violeta'}`}
                >
                  {x.nombre}
                </button>
              ))}
            </div>
            <p className="mt-1 text-[12px] text-carbon-500">Elegí la que figura en la etiqueta o la caja.</p>
          </div>
        )}
        {medida ? (
          <div>
            <Grupo titulo={`${medida.titulo} (${medida.unidad})`}>
              {medida.opciones.map((t) => (
                <Chip key={t} activo={talle === t} onClick={() => { setTalle(t); setEscribeMedida(false); }}>{t.replace(/ .*/, '')}</Chip>
              ))}
              <Chip activo={escribeMedida || otraMedida} onClick={() => { setEscribeMedida(true); setTalle(''); }}>Otro</Chip>
              <Chip activo={talle === medida.sinMedida.valor} onClick={() => { setTalle(medida.sinMedida.valor); setEscribeMedida(false); }}>{medida.sinMedida.nombre}</Chip>
            </Grupo>
            {(escribeMedida || otraMedida) && (
              <label className="relative mt-2 block w-36">
                <input
                  className="campo pr-12 text-[16px]"
                  inputMode="numeric"
                  autoFocus={escribeMedida}
                  value={talle.replace(/\D/g, '')}
                  onChange={(e) => {
                    const n = e.target.value.replace(/\D/g, '').slice(0, 4);
                    setEscribeMedida(true);
                    setTalle(n ? `${Number(n)} ${medida.unidad}` : '');
                  }}
                  aria-label={`${medida.titulo} en ${medida.unidad}`}
                />
                <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-sm text-carbon-500">{medida.unidad}</span>
              </label>
            )}
            <p className="mt-2 text-[12px] text-carbon-500">{medida.ayuda}</p>
          </div>
        ) : (
          <Grupo titulo="Talle">
            {tallesPrincipales.map((t) => (
              <Chip key={t} activo={talle === t} onClick={() => setTalle(t)}>{categoria === 'calzados' ? t.replace(/^\S+ /, '') : t}</Chip>
            ))}
            {talle && !talles.includes(talle) && <Chip activo onClick={() => setTalle('')}>{talle}</Chip>}
          </Grupo>
        )}
        {conNumeros && (
          <div>
            <Grupo titulo="O talle por número">
              {TALLES_NUMERO.map((t) => (
                <Chip key={t} activo={talle === t} onClick={() => setTalle(t)}>{t}</Chip>
              ))}
            </Grupo>
            <p className="mt-2 text-[12px] text-carbon-500">Jeans, pantalones y camisas que vienen por número: elegí el que figura en la etiqueta.</p>
          </div>
        )}
        <Grupo titulo="¿Es nuevo o usado?">
          {ORIGENES_PRENDA.map((o) => (
            <Chip key={o.valor} activo={origen === o.valor} onClick={() => cambiarOrigen(o.valor)}>{o.nombre}</Chip>
          ))}
        </Grupo>
        {ayudaOrigen && <p className="-mt-2 text-[12px] text-carbon-500">{ayudaOrigen}</p>}
        <Grupo titulo="Estado">
          {estados.map((e) => (
            <Chip key={e.valor} activo={estado === e.valor} onClick={() => setEstado(e.valor)}>{e.nombre}</Chip>
          ))}
        </Grupo>
        {ayudaEstado && <p className="-mt-2 text-[12px] text-carbon-500">{ayudaEstado}</p>}

        <div>
          <p className="etiqueta-campo">Detalles a tener en cuenta</p>
          <p className="mb-2 text-[12px] text-carbon-500">Marcá todo lo que tenga. Ser claro evita devoluciones y da confianza.</p>
          <div className="flex flex-wrap gap-2">
            <Chip activo={sinDetalles} onClick={() => alternarDetalle(SIN_DETALLES)}>
              {sinDetalles && <Check className="h-4 w-4" />} Sin detalles
            </Chip>
            {opcionesDetalle.map((d) => (
              <Chip key={d.valor} activo={detalles.includes(d.valor)} onClick={() => alternarDetalle(d.valor)}>
                {detalles.includes(d.valor) && <Check className="h-4 w-4" />} {d.nombre}
              </Chip>
            ))}
          </div>
          {detalles.length > 0 && !sinDetalles && (
            <label className="mt-3 block">
              <span className="etiqueta-campo">¿Dónde está y cómo se ve? (opcional)</span>
              <input
                className="campo"
                value={detallesNota}
                onChange={(e) => setDetallesNota(e.target.value)}
                maxLength={200}
                placeholder={categoria === 'perfumes' ? 'Ej. Queda más o menos el 80%' : categoria === 'relojes' ? 'Ej. Rayón chico en el vidrio, casi no se nota' : 'Ej. Mancha chica en la manga izquierda, casi no se nota'}
              />
              <span className="mt-1 block text-[12px] text-carbon-500">Sumá una foto del detalle arriba: es lo que más tranquiliza al comprador.</span>
            </label>
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          {!medida && <CampoMarca categoria={categoria} valor={marca} cambiar={setMarca} etiqueta="Marca (opcional)" />}
          {categoria !== 'perfumes' && (
            <label className="block">
              <span className="etiqueta-campo">Color y material (opcional)</span>
              <input className="campo" value={color} onChange={(e) => setColor(e.target.value)} placeholder={categoria === 'relojes' ? 'Plateado · Malla de acero' : 'Azul · Algodón'} />
            </label>
          )}
        </div>
        <label className="block">
          <span className="etiqueta-campo">Descripción (opcional)</span>
          <textarea className="campo h-24 py-3" value={descripcion} onChange={(e) => setDescripcion(e.target.value)} maxLength={1000} placeholder={categoria === 'perfumes' ? 'Notas, duración, si trae caja y cuánto queda…' : categoria === 'relojes' ? 'Modelo, material, resistencia al agua, garantía…' : nuevo ? 'Medidas, materiales, colores disponibles…' : 'Medidas, detalles, por qué la vendés…'} />
        </label>
      </section>

      <section className="tarjeta space-y-3 p-5">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="etiqueta-campo">Precio</span>
            <div className="relative">
              <span className="absolute left-4 top-1/2 -translate-y-1/2 text-[15px] font-bold text-carbon-500">Gs.</span>
              <input className="campo pl-12 text-lg font-extrabold text-violeta" inputMode="numeric" value={precioLista ? precioLista.toLocaleString('es-PY').replace(/,/g, '.') : ''} onChange={(e) => setPrecio(e.target.value)} placeholder="120.000" />
            </div>
          </label>
          <label className="block">
            <span className="etiqueta-campo">{nuevo ? 'Precio antes (opcional)' : 'Precio original nuevo (opcional)'}</span>
            <input className="campo" inputMode="numeric" value={parseGs(precioOriginal) ? parseGs(precioOriginal).toLocaleString('es-PY').replace(/,/g, '.') : ''} onChange={(e) => setPrecioOriginal(e.target.value)} placeholder="Para mostrar el ahorro" />
          </label>
        </div>
        <div className="space-y-3 rounded-2xl border border-carbon/10 p-4">
          <label className="flex items-center justify-between gap-3">
            <span>
              <span className="block text-sm font-bold text-carbon">Descuento en esta prenda</span>
              <span className="block text-[12px] text-carbon-500">Se muestra el precio anterior tachado y el % OFF. Lo podés apagar cuando quieras.</span>
            </span>
            <input type="checkbox" className="h-5 w-5 accent-violeta" checked={descuentoActivo} onChange={(e) => setDescuentoActivo(e.target.checked)} />
          </label>
          {descuentoActivo && (
            <div className="flex items-center gap-3">
              <div className="relative w-28">
                <input className="campo pr-8" inputMode="numeric" value={descuentoPct} onChange={(e) => setDescuentoPct(e.target.value.replace(/\D/g, '').slice(0, 2))} placeholder="20" aria-label="Porcentaje de descuento" />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-carbon-500">%</span>
              </div>
              {conDescuento && precioLista > 0 && (
                <p className="text-sm">
                  <span className="text-carbon-300 line-through">{gs(precioLista)}</span>{' '}
                  <span className="font-extrabold text-violeta">{gs(precioNum)}</span>{' '}
                  <span className="rounded-full bg-violeta px-2 py-0.5 text-[11px] font-bold text-lila">−{pctNum}%</span>
                </p>
              )}
            </div>
          )}
          <label className="flex items-center justify-between gap-3 border-t border-carbon/5 pt-3">
            <span>
              <span className="block text-sm font-bold text-carbon">Participa en Pasamanos Multiplica</span>
              <span className="block text-[12px] text-carbon-500">Entra en tu descuento por llevar varias prendas (se configura en Panel → Pasamanos Multiplica).</span>
            </span>
            <input type="checkbox" className="h-5 w-5 accent-violeta" checked={multiplica} onChange={(e) => setMultiplica(e.target.checked)} />
          </label>
        </div>
        {precioNum > 0 && (
          <div className="flex items-center justify-between rounded-2xl bg-lila/30 px-4 py-3">
            <span className="flex items-center gap-1.5 text-sm font-semibold text-violeta"><Sparkles className="h-4 w-4" /> {modoAdmin ? 'El vendedor recibe' : 'Vas a recibir'}</span>
            <span className="text-right">
              <span className="block text-lg font-extrabold text-violeta">{gs(recibe)}</span>
              <span className="block text-[11px] text-carbon-500">
                Comisión {comisionPct}%{nombrePlan ? ` (plan ${nombrePlan})` : ''} · {gs(precioNum - recibe)}
              </span>
            </span>
          </div>
        )}
        {!inventario && !modoAdmin && (
          <p className="text-[12px] text-carbon-500">
            Con Habitual o Profesional la comisión baja, tus publicaciones duran más y podés cargar stock de varias unidades.{' '}
            <a href="/vender/suscripcion" className="font-bold text-violeta underline">Ver planes</a>
          </p>
        )}
      </section>

      {inventario && (
        <section className="tarjeta space-y-3 p-5">
          <p className="flex items-center gap-1.5 font-extrabold text-violeta"><Boxes className="h-5 w-5" /> Inventario</p>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="block">
              <span className="etiqueta-campo">Unidades en stock</span>
              <input className="campo" inputMode="numeric" value={stock} onChange={(e) => setStock(e.target.value.replace(/\D/g, ''))} placeholder="1" />
            </label>
            {!modoAdmin && (<>
            <label className="block">
              <span className="etiqueta-campo">SKU / código (opcional)</span>
              <input className="campo" value={sku} onChange={(e) => setSku(e.target.value)} maxLength={40} placeholder="REM-001" />
            </label>
            <label className="block">
              <span className="etiqueta-campo">Costo por unidad (opcional)</span>
              <input className="campo" inputMode="numeric" value={costoNum ? costoNum.toLocaleString('es-PY').replace(/,/g, '.') : ''} onChange={(e) => setCosto(e.target.value)} placeholder="Gs." />
            </label>
            </>)}
          </div>
          {!modoAdmin && <p className="text-[12px] text-carbon-500">
            El SKU y el costo solo los ves vos.
            {costoNum > 0 && precioNum > 0 && (
              <>
                {' '}Ganancia por unidad después de la comisión: <b className={recibe - costoNum >= 0 ? 'text-ok' : 'text-error'}>{gs(recibe - costoNum)}</b>.
              </>
            )}
          </p>}
        </section>
      )}

      {error && <Aviso tipo="error">{error}</Aviso>}
      <button className="btn-primario w-full" onClick={publicar} disabled={guardando || subiendo}>
        {(guardando || subiendo) && <Loader2 className="h-5 w-5 animate-spin" />}
        {subiendo ? 'Revisando y subiendo fotos…' : inicial?.id ? 'Guardar cambios' : medida ? `Publicar ${nombreCosa.replace('el ', '')}` : 'Publicar prenda'}
      </button>
    </div>
  );
}

function Grupo({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="etiqueta-campo">{titulo}</p>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

function Chip({ activo, onClick, children }: { activo: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} className={`chip gap-1 ${activo ? 'chip-activo' : ''}`}>
      {children}
    </button>
  );
}
