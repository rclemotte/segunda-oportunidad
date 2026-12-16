'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check, ImagePlus, Loader2, X } from 'lucide-react';
import { crearClienteNavegador } from '@/lib/supabase/client';
import { comprimirImagen, idAleatorio } from '@/lib/imagen';
import { urlFoto } from '@/lib/storage';
import { gs } from '@/lib/format';
import { Aviso } from '@/components/ui/Aviso';
import { CATEGORIAS_HISTORIA, MAX_PRODUCTOS_HISTORIA, type CategoriaHistoria } from '@/lib/historias';
import type { Prenda } from '@/lib/tipos';
import { crearHistoria } from './actions';

type Opcion = Pick<Prenda, 'id' | 'titulo' | 'precio_gs' | 'talle' | 'fotos'>;

/**
 * Subir una historia: una foto vertical (solo fotos, sin videos por ahora), categoría, texto corto y hasta 4 productos
 * propios para que la gente los vea o los compre desde la historia. La foto va a <user_id>/historias/ del bucket `prendas`.
 */
export function NuevaHistoria({ usuarioId, prendas }: { usuarioId: string; prendas: Opcion[] }) {
  const [archivo, setArchivo] = useState<File | null>(null);
  const [vista, setVista] = useState<string | null>(null);
  const [categoria, setCategoria] = useState<CategoriaHistoria>('novedades');
  const [texto, setTexto] = useState('');
  const [elegidas, setElegidas] = useState<string[]>([]);
  const [buscar, setBuscar] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  const [ok, setOk] = useState(false);
  const entrada = useRef<HTMLInputElement>(null);
  const router = useRouter();

  const elegirFoto = (f: File | null | undefined) => {
    setError('');
    setOk(false);
    if (!f) return;
    if (!f.type.startsWith('image/')) return setError('Por ahora las historias son solo fotos (JPG, PNG o WEBP).');
    if (vista) URL.revokeObjectURL(vista);
    setArchivo(f);
    setVista(URL.createObjectURL(f));
  };

  const alternar = (id: string) =>
    setElegidas((xs) => (xs.includes(id) ? xs.filter((x) => x !== id) : xs.length >= MAX_PRODUCTOS_HISTORIA ? xs : [...xs, id]));

  async function publicar() {
    if (!archivo) return setError('Elegí una foto.');
    setEnviando(true);
    setError('');
    const supabase = crearClienteNavegador();
    const destino = `${usuarioId}/historias/${idAleatorio()}.jpg`;
    const blob = await comprimirImagen(archivo, 1600, 0.85);
    const { error: e } = await supabase.storage.from('prendas').upload(destino, blob, { contentType: 'image/jpeg', cacheControl: '31536000' });
    if (e) {
      setEnviando(false);
      return setError('No pudimos subir la foto: ' + e.message);
    }
    const r = await crearHistoria({ foto: destino, texto, categoria, prendas: elegidas });
    setEnviando(false);
    if (r.error) {
      await supabase.storage.from('prendas').remove([destino]);
      return setError(r.error);
    }
    if (vista) URL.revokeObjectURL(vista);
    setArchivo(null);
    setVista(null);
    setTexto('');
    setElegidas([]);
    setOk(true);
    router.refresh();
  }

  const t = buscar.trim().toLowerCase();
  const lista = t ? prendas.filter((p) => p.titulo.toLowerCase().includes(t)) : prendas;
  // Las elegidas siempre a la vista
  const visibles = [...prendas.filter((p) => elegidas.includes(p.id)), ...lista.filter((p) => !elegidas.includes(p.id))].slice(0, 40);

  return (
    <section className="tarjeta space-y-4 p-4">
      <p className="font-extrabold text-tinta">Nueva historia</p>
      <input
        ref={entrada}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/*"
        className="hidden"
        onChange={(e) => {
          elegirFoto(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      <div className="flex gap-4">
        <button
          type="button"
          onClick={() => entrada.current?.click()}
          className="relative grid aspect-[9/16] w-32 shrink-0 place-items-center overflow-hidden rounded-2xl border-2 border-dashed border-violeta-300 bg-lavanda/50 text-violeta"
          aria-label="Elegir foto"
        >
          {vista ? (
            <>
              <img src={vista} alt="" className="absolute inset-0 h-full w-full object-cover" />
              {texto && <span className="absolute inset-x-1.5 bottom-2 line-clamp-3 text-left text-[10px] font-bold leading-tight text-white drop-shadow">{texto}</span>}
            </>
          ) : (
            <span className="flex flex-col items-center gap-1 px-2 text-center text-[12px] font-bold">
              <ImagePlus className="h-7 w-7" /> Elegir foto
            </span>
          )}
        </button>
        <div className="min-w-0 flex-1 space-y-3">
          <div>
            <span className="etiqueta-campo">Categoría</span>
            <div className="flex flex-wrap gap-1.5">
              {CATEGORIAS_HISTORIA.map((c) => (
                <button key={c.valor} type="button" onClick={() => setCategoria(c.valor)} className={`chip h-8 px-3 text-[12px] ${categoria === c.valor ? 'chip-activo' : ''}`}>
                  {c.label}
                </button>
              ))}
            </div>
          </div>
          <label className="block">
            <span className="etiqueta-campo">Texto (opcional)</span>
            <textarea
              className="campo min-h-[64px] resize-none"
              maxLength={140}
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              placeholder="¡Llegó lo nuevo! Todo a mitad de precio hasta el domingo"
            />
            <span className="mt-0.5 block text-right text-[11px] text-carbon-500">{texto.length}/140</span>
          </label>
        </div>
      </div>
      <p className="text-[12px] text-carbon-500">Foto vertical (como en Instagram). Sin teléfonos, links ni datos de contacto: la compra se hace siempre en Pasamanos.</p>

      <div>
        <span className="etiqueta-campo">
          Productos para comprar desde la historia ({elegidas.length}/{MAX_PRODUCTOS_HISTORIA})
        </span>
        {prendas.length === 0 ? (
          <p className="text-[13px] text-carbon-500">No tenés productos publicados. La historia sale igual, con el botón a tu tienda.</p>
        ) : (
          <>
            {prendas.length > 8 && <input className="campo mb-2 h-10" value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="Buscar en tus productos" />}
            <div className="sin-scroll -mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
              {visibles.map((p) => {
                const si = elegidas.includes(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => alternar(p.id)}
                    className={`relative w-24 shrink-0 overflow-hidden rounded-2xl border-2 text-left ${si ? 'border-violeta' : 'border-transparent'}`}
                  >
                    <img src={urlFoto(p.fotos?.[0])} alt="" className="aspect-square w-full object-cover" />
                    <span className="block truncate px-1.5 pt-1 text-[11px] font-semibold text-tinta">{p.titulo}</span>
                    <span className="block px-1.5 pb-1.5 text-[11px] font-extrabold text-violeta">{gs(p.precio_gs)}</span>
                    {si && (
                      <span className="absolute right-1 top-1 grid h-6 w-6 place-items-center rounded-full bg-violeta text-white">
                        <Check className="h-4 w-4" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </>
        )}
      </div>

      {error && <Aviso tipo="error">{error}</Aviso>}
      {ok && <Aviso tipo="ok">Listo: tu historia ya se ve en el inicio y en tu tienda durante 24 horas.</Aviso>}
      <div className="flex gap-2">
        {archivo && (
          <button
            type="button"
            className="btn-secundario h-12 px-4"
            onClick={() => {
              if (vista) URL.revokeObjectURL(vista);
              setArchivo(null);
              setVista(null);
            }}
          >
            <X className="h-4 w-4" /> Quitar
          </button>
        )}
        <button type="button" onClick={publicar} disabled={enviando || !archivo} className="btn-primario h-12 flex-1">
          {enviando ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Publicar historia
        </button>
      </div>
    </section>
  );
}
