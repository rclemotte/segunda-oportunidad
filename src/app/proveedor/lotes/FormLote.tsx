'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ImagePlus, Loader2, Plus, Trash2, X } from 'lucide-react';
import { crearClienteNavegador } from '@/lib/supabase/client';
import { comprimirImagen, idAleatorio } from '@/lib/imagen';
import { CATEGORIAS } from '@/lib/catalogo';
import { gs, parseGs } from '@/lib/format';
import { urlFoto } from '@/lib/storage';
import { ESTADOS_MERCADERIA, LOGISTICA_LOTE, type Lote, type TramoVolumen } from '@/lib/lotes';
import { Aviso } from '@/components/ui/Aviso';
import { guardarLote } from '../actions';

type Foto = { path: string; subiendo?: boolean; local?: string };
const fmt = (n: number | null | undefined) => (n ? n.toLocaleString('es-PY').replace(/,/g, '.') : '');
const lista = (t: string) => t.split(',').map((x) => x.trim()).filter(Boolean);

function Casilla({ checked, onChange, children, ayuda, disabled }: { checked: boolean; onChange: (v: boolean) => void; children: React.ReactNode; ayuda?: string; disabled?: boolean }) {
  return (
    <label className={`flex items-start gap-2.5 rounded-xl p-2 text-sm ${disabled ? 'opacity-40' : 'hover:bg-fondo'}`}>
      <input type="checkbox" className="mt-1" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span>
        <b className="text-carbon">{children}</b>
        {ayuda && <span className="block text-[12px] text-carbon-500">{ayuda}</span>}
      </span>
    </label>
  );
}

export function FormLote({ usuarioId, inicial }: { usuarioId: string; inicial?: Lote }) {
  const router = useRouter();
  const [fotos, setFotos] = useState<Foto[]>((inicial?.fotos ?? []).map((path) => ({ path })));
  const [nombre, setNombre] = useState(inicial?.nombre ?? '');
  const [categoria, setCategoria] = useState(inicial?.categoria ?? 'mujer');
  const [mercaderia, setMercaderia] = useState(inicial?.estado_mercaderia ?? 'nuevo');
  const [descripcion, setDescripcion] = useState(inicial?.descripcion ?? '');
  const [inventario, setInventario] = useState<'detallado' | 'agrupado'>(inicial?.inventario ?? 'detallado');
  const [cantidad, setCantidad] = useState(String(inicial?.inventario === 'agrupado' ? inicial.cantidad_total : ''));
  const [marcas, setMarcas] = useState((inicial?.inventario === 'agrupado' ? inicial.marcas : []).join(', '));
  const [modelos, setModelos] = useState((inicial?.inventario === 'agrupado' ? inicial.modelos : []).join(', '));
  const [talles, setTalles] = useState((inicial?.inventario === 'agrupado' ? inicial.talles : []).join(', '));
  const [colores, setColores] = useState((inicial?.inventario === 'agrupado' ? inicial.colores : []).join(', '));
  const [netoUnidad, setNetoUnidad] = useState(inicial?.neto_unidad_gs ?? 0);
  const [netoCompleto, setNetoCompleto] = useState(inicial?.neto_completo_gs ?? 0);
  const [tramos, setTramos] = useState<TramoVolumen[]>(inicial?.precio_volumen ?? []);
  const [minima, setMinima] = useState(String(inicial?.compra_minima ?? 1));
  const [maximo, setMaximo] = useState(String(inicial?.maximo_comprador ?? ''));
  const [garantia, setGarantia] = useState(inicial?.garantia ?? '');
  const [fechaLimite, setFechaLimite] = useState(inicial?.fecha_limite ?? '');
  const [preparacion, setPreparacion] = useState(inicial?.costo_preparacion_gs ?? 0);
  const [peso, setPeso] = useState(inicial?.peso_unidad_kg ? String(inicial.peso_unidad_kg) : '');
  const [logistica, setLogistica] = useState<string[]>(inicial?.logistica ?? ['multienvios_domicilio', 'multienvios_sucursal']);
  const [soloCompleto, setSoloCompleto] = useState(inicial?.solo_completo ?? false);
  const [parciales, setParciales] = useState(inicial?.acepta_parciales ?? true);
  const [colectiva, setColectiva] = useState(inicial?.acepta_colectiva ?? false);
  const [objetivo, setObjetivo] = useState(String(inicial?.objetivo_unidades ?? ''));
  const [paquetes, setPaquetes] = useState(inicial?.divide_paquetes ?? false);
  const [eligen, setEligen] = useState(inicial?.compradores_eligen ?? false);
  const [surtidos, setSurtidos] = useState(inicial?.solo_surtidos ?? false);
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);

  async function agregarFotos(l: FileList | null) {
    if (!l) return;
    const archivos = Array.from(l).slice(0, 10 - fotos.length);
    const supabase = crearClienteNavegador();
    const nuevas: Foto[] = archivos.map((a) => ({ path: `${usuarioId}/lote-${idAleatorio()}.jpg`, subiendo: true, local: URL.createObjectURL(a) }));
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
    if (fotos.some((f) => f.subiendo)) return setError('Esperá que terminen de subir las fotos.');
    if (nombre.trim().length < 3) return setError('Poné un nombre al lote.');
    if (!logistica.length) return setError('Elegí al menos una forma de envío.');
    if (colectiva && !soloCompleto && !(Number(objetivo) > 0)) return setError('Poné el objetivo mínimo de la compra colectiva.');
    if (colectiva && !soloCompleto && !fechaLimite) return setError('La compra colectiva necesita una fecha límite: es el día en que se cierra si no se llega al objetivo.');
    if (maximo && Number(maximo) < Number(minima)) return setError('La cantidad máxima por comprador no puede ser menor que la compra mínima.');
    setGuardando(true);
    const r = await guardarLote({
      id: inicial?.id,
      nombre,
      categoria,
      estadoMercaderia: mercaderia,
      descripcion,
      fotos: fotos.map((f) => f.path),
      inventario,
      cantidadTotal: Number(cantidad) || 0,
      marcas: lista(marcas),
      modelos: lista(modelos),
      talles: lista(talles),
      colores: lista(colores),
      netoUnidadGs: netoUnidad,
      netoCompletoGs: netoCompleto || null,
      precioVolumen: tramos,
      compraMinima: Number(minima) || 1,
      maximoComprador: Number(maximo) || null,
      garantia,
      fechaLimite: fechaLimite || null,
      costoPreparacionGs: preparacion,
      pesoUnidadKg: Number(peso.replace(',', '.')) || null,
      logistica,
      soloCompleto,
      aceptaParciales: parciales,
      aceptaColectiva: colectiva,
      objetivoUnidades: Number(objetivo) || null,
      dividePaquetes: paquetes,
      compradoresEligen: eligen,
      soloSurtidos: surtidos,
    });
    setGuardando(false);
    if (r.error) return setError(r.error);
    router.push(`/proveedor/lotes/${r.id}${inicial ? '' : '?nuevo=1'}`);
    router.refresh();
  }

  return (
    <div className="space-y-5">
      <section className="tarjeta space-y-4 p-5">
        <h2 className="text-lg font-extrabold text-violeta">1. El lote</h2>
        <div>
          <p className="etiqueta-campo">Fotografías representativas (hasta 10)</p>
          <div className="flex flex-wrap gap-2">
            {fotos.map((f) => (
              <div key={f.path} className="relative h-28 w-24 overflow-hidden rounded-xl bg-lavanda">
                <img src={f.local ?? urlFoto(f.path)} alt="" className="h-full w-full object-cover" />
                {f.subiendo && <Loader2 className="absolute inset-0 m-auto h-6 w-6 animate-spin text-white" />}
                <button type="button" aria-label="Quitar foto" className="absolute right-1 top-1 rounded-full bg-white/90 p-1" onClick={() => setFotos((x) => x.filter((y) => y.path !== f.path))}>
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
            {fotos.length < 10 && (
              <label className="flex h-28 w-24 cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-violeta/30 text-[12px] text-violeta">
                <ImagePlus className="h-6 w-6" /> Agregar
                <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => agregarFotos(e.target.files)} />
              </label>
            )}
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="sm:col-span-3">
            <span className="etiqueta-campo">Nombre del lote</span>
            <input className="campo" maxLength={100} placeholder="Ej.: Liquidación invierno 2025 · camperas y buzos" value={nombre} onChange={(e) => setNombre(e.target.value)} />
          </label>
          <label>
            <span className="etiqueta-campo">Categoría</span>
            <select className="campo" value={categoria} onChange={(e) => setCategoria(e.target.value)}>
              {CATEGORIAS.map((c) => <option key={c.slug} value={c.slug}>{c.nombre}</option>)}
            </select>
          </label>
          <label>
            <span className="etiqueta-campo">Estado de la mercadería</span>
            <select className="campo" value={mercaderia} onChange={(e) => setMercaderia(e.target.value)}>
              {ESTADOS_MERCADERIA.map((c) => <option key={c.valor} value={c.valor}>{c.nombre}</option>)}
            </select>
          </label>
          <label>
            <span className="etiqueta-campo">Fecha límite de liquidación</span>
            <input className="campo" type="date" value={fechaLimite} onChange={(e) => setFechaLimite(e.target.value)} />
          </label>
          <label className="sm:col-span-3">
            <span className="etiqueta-campo">Descripción de la composición</span>
            <textarea className="campo min-h-24 py-3" maxLength={3000} placeholder="Qué trae el lote: tipos de prenda, proporción de talles, marcas, si hay fallas…" value={descripcion} onChange={(e) => setDescripcion(e.target.value)} />
          </label>
          <label className="sm:col-span-3">
            <span className="etiqueta-campo">Condiciones de garantía</span>
            <textarea className="campo min-h-16 py-3" maxLength={1000} placeholder="Ej.: cambio por fallas de fábrica dentro de 7 días de recibido" value={garantia} onChange={(e) => setGarantia(e.target.value)} />
          </label>
        </div>
      </section>

      <section className="tarjeta space-y-4 p-5">
        <h2 className="text-lg font-extrabold text-violeta">2. Inventario</h2>
        <div className="grid gap-2 sm:grid-cols-2">
          {([
            ['detallado', 'Detallado por producto y variante', 'Cada marca, modelo, talle y color con su cantidad. Lo cargás en el paso siguiente, a mano o con Excel / CSV.'],
            ['agrupado', 'Agrupado (sin detalle)', 'Solo el total de unidades y qué marcas, talles y colores trae. Sirve para lotes surtidos que no tenés contados por variante.'],
          ] as const).map(([v, t, a]) => (
            <button key={v} type="button" onClick={() => setInventario(v)} className={`rounded-2xl border-2 p-3 text-left text-sm ${inventario === v ? 'border-violeta bg-lavanda' : 'border-carbon/10'}`}>
              <b className="text-violeta">{t}</b>
              <span className="block text-[12px] text-carbon-500">{a}</span>
            </button>
          ))}
        </div>
        {inventario === 'agrupado' && (
          <div className="grid gap-3 sm:grid-cols-2">
            <label>
              <span className="etiqueta-campo">Cantidad total de unidades</span>
              <input className="campo" inputMode="numeric" value={cantidad} onChange={(e) => setCantidad(e.target.value.replace(/\D/g, ''))} />
            </label>
            <label>
              <span className="etiqueta-campo">Marcas (separadas por coma)</span>
              <input className="campo" value={marcas} onChange={(e) => setMarcas(e.target.value)} />
            </label>
            <label>
              <span className="etiqueta-campo">Modelos</span>
              <input className="campo" value={modelos} onChange={(e) => setModelos(e.target.value)} />
            </label>
            <label>
              <span className="etiqueta-campo">Talles</span>
              <input className="campo" placeholder="S, M, L, XL" value={talles} onChange={(e) => setTalles(e.target.value)} />
            </label>
            <label className="sm:col-span-2">
              <span className="etiqueta-campo">Colores</span>
              <input className="campo" value={colores} onChange={(e) => setColores(e.target.value)} />
            </label>
          </div>
        )}
      </section>

      <section className="tarjeta space-y-4 p-5">
        <h2 className="text-lg font-extrabold text-violeta">3. Precio que pedís</h2>
        <p className="text-[13px] text-carbon-500">
          Es lo que recibís vos, neto. Pasamanos suma su servicio, impuestos y costos de cobro al precio que ve el comprador.
        </p>
        <div className="grid gap-3 sm:grid-cols-3">
          <label>
            <span className="etiqueta-campo">Por unidad</span>
            <input className="campo font-bold" inputMode="numeric" value={fmt(netoUnidad)} onChange={(e) => setNetoUnidad(parseGs(e.target.value))} />
          </label>
          <label>
            <span className="etiqueta-campo">Por el lote completo (opcional)</span>
            <input className="campo" inputMode="numeric" value={fmt(netoCompleto)} onChange={(e) => setNetoCompleto(parseGs(e.target.value))} />
          </label>
          <label>
            <span className="etiqueta-campo">Costo de preparación por pedido</span>
            <input className="campo" inputMode="numeric" placeholder="0" value={fmt(preparacion)} onChange={(e) => setPreparacion(parseGs(e.target.value))} />
          </label>
        </div>
        <div>
          <p className="etiqueta-campo">Precio por volumen (opcional)</p>
          <div className="space-y-2">
            {tramos.map((t, i) => (
              <div key={i} className="flex flex-wrap items-center gap-2 text-sm">
                <span>Desde</span>
                <input className="campo w-24" inputMode="numeric" value={t.desde || ''} onChange={(e) => setTramos(tramos.map((x, j) => (j === i ? { ...x, desde: Number(e.target.value.replace(/\D/g, '')) } : x)))} />
                <span>unidades:</span>
                <input className="campo w-36" inputMode="numeric" value={fmt(t.neto_unidad_gs)} onChange={(e) => setTramos(tramos.map((x, j) => (j === i ? { ...x, neto_unidad_gs: parseGs(e.target.value) } : x)))} />
                <span>por unidad</span>
                <button type="button" aria-label="Quitar tramo" className="p-2 text-error" onClick={() => setTramos(tramos.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></button>
              </div>
            ))}
            {tramos.length < 6 && (
              <button type="button" className="btn-secundario h-10 px-3 text-[13px]" onClick={() => setTramos([...tramos, { desde: 0, neto_unidad_gs: 0 }])}>
                <Plus className="h-4 w-4" /> Agregar tramo
              </button>
            )}
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <label>
            <span className="etiqueta-campo">Compra mínima (unidades)</span>
            <input className="campo" inputMode="numeric" value={minima} onChange={(e) => setMinima(e.target.value.replace(/\D/g, ''))} />
          </label>
          <label>
            <span className="etiqueta-campo">Máximo por comprador (opcional)</span>
            <input className="campo" inputMode="numeric" value={maximo} onChange={(e) => setMaximo(e.target.value.replace(/\D/g, ''))} />
          </label>
          <label>
            <span className="etiqueta-campo">Peso aproximado por unidad (kg)</span>
            <input className="campo" inputMode="decimal" placeholder="0,4" value={peso} onChange={(e) => setPeso(e.target.value.replace(/[^\d.,]/g, ''))} />
          </label>
        </div>
      </section>

      <section className="tarjeta space-y-3 p-5">
        <h2 className="text-lg font-extrabold text-violeta">4. Condiciones de liquidación</h2>
        <Casilla checked={soloCompleto} onChange={setSoloCompleto} ayuda="Se vende entero a un solo comprador. Desactiva las demás opciones.">
          Solamente acepto liquidar el lote completo
        </Casilla>
        <div className="grid gap-1 sm:grid-cols-2">
          <Casilla checked={parciales} onChange={setParciales} disabled={soloCompleto} ayuda="Se puede vender en partes a varios compradores.">Acepto ventas parciales</Casilla>
          <Casilla checked={paquetes} onChange={setPaquetes} disabled={soloCompleto} ayuda="Microlotes: el inventario se divide en paquetes más chicos.">Acepto dividir el inventario en paquetes</Casilla>
          <Casilla checked={eligen && !surtidos} onChange={setEligen} disabled={soloCompleto || surtidos} ayuda="El comprador arma su pedido eligiendo productos (en la próxima etapa vas a poder poner reglas para que no se lleven solo lo mejor).">Acepto que los compradores seleccionen productos</Casilla>
          <Casilla checked={surtidos} onChange={setSurtidos} disabled={soloCompleto} ayuda="Solo se venden paquetes surtidos armados por vos.">Solamente comercializo surtidos predefinidos</Casilla>
          <Casilla checked={colectiva} onChange={setColectiva} disabled={soloCompleto} ayuda="Varios comerciantes se anotan; la venta se confirma solo si se llega al objetivo antes de la fecha límite.">Acepto un objetivo mínimo colectivo</Casilla>
          {colectiva && !soloCompleto && (
            <label className="p-2">
              <span className="etiqueta-campo">Objetivo mínimo (unidades)</span>
              <input className="campo" inputMode="numeric" value={objetivo} onChange={(e) => setObjetivo(e.target.value.replace(/\D/g, ''))} />
            </label>
          )}
          {colectiva && !soloCompleto && (
            <p className="p-2 text-[12px] text-carbon-500">
              Los compradores se anotan sin pagar. Al llegar al objetivo tienen 48 horas para pagar, y recién cuando lo pagado llega al objetivo te avisamos para preparar.
              Si llega la fecha límite sin juntarse: {'"'}Acepto ventas parciales{'"'} vende lo que se pagó; si no, se devuelve el dinero y las unidades vuelven al lote.
            </p>
          )}
        </div>
      </section>

      <section className="tarjeta space-y-3 p-5">
        <h2 className="text-lg font-extrabold text-violeta">5. Envío</h2>
        <p className="text-[13px] text-carbon-500">
          Vos preparás y embalás los paquetes; la transportadora los retira de tu depósito. Envíos de hasta 5 kg tienen tarifa fija; más pesados se cotizan antes de que el comprador pague.
        </p>
        <div className="grid gap-1 sm:grid-cols-3">
          {LOGISTICA_LOTE.map((o) => (
            <Casilla key={o.valor} checked={logistica.includes(o.valor)} onChange={(v) => setLogistica(v ? [...logistica, o.valor] : logistica.filter((x) => x !== o.valor))}>
              {o.nombre}
            </Casilla>
          ))}
        </div>
      </section>

      {netoUnidad > 0 && Number(minima) > 1 && (
        <p className="text-[13px] text-carbon-500">Con la compra mínima recibís {gs(netoUnidad * Number(minima) + preparacion)} por pedido.</p>
      )}
      {error && <Aviso tipo="error">{error}</Aviso>}
      <button type="button" className="btn-lima h-12 w-full sm:w-auto sm:px-8" onClick={guardar} disabled={guardando}>
        {guardando && <Loader2 className="h-5 w-5 animate-spin" />} {inicial ? 'Guardar cambios' : inventario === 'detallado' ? 'Guardar y cargar inventario' : 'Guardar lote'}
      </button>
    </div>
  );
}
