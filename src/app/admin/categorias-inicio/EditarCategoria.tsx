'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check, Images, Loader2, RotateCcw, Search, Upload, X } from 'lucide-react';
import { crearClienteNavegador } from '@/lib/supabase/client';
import { comprimirImagen, idAleatorio } from '@/lib/imagen';
import { urlFoto } from '@/lib/storage';
import { fotosDePrendas, guardarFotosCategoria, type FotoPrenda } from './actions';

/**
 * Una categoría del inicio: muestra la foto que se ve hoy. Se cambia eligiendo 1 o 2 fotos de las prendas ya publicadas
 * (galería) o subiendo una nueva, que va a <user_id>/portada/ del bucket `prendas`.
 */
export function EditarCategoria({
  slug,
  nombre,
  usuarioId,
  fotos,
  elegida,
  sinAutomatica = false,
  ilustracion,
}: {
  slug: string;
  nombre: string;
  usuarioId: string;
  fotos: string[];
  elegida: boolean;
  /** Banners de la portada: sin foto elegida no hay automática, se muestra un ícono */
  sinAutomatica?: boolean;
  /** Categorías del inicio: sin foto elegida se muestra esta ilustración fija (public/categorias) */
  ilustracion?: string;
}) {
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  const [galeria, setGaleria] = useState(false);
  const entrada = useRef<HTMLInputElement>(null);
  const router = useRouter();

  async function guardar(nuevas: string[] | null) {
    setError('');
    setEnviando(true);
    const r = await guardarFotosCategoria(slug, nuevas);
    setEnviando(false);
    if (r.error) {
      setError(r.error);
      return false;
    }
    router.refresh();
    return true;
  }

  async function subir(archivos: File[]) {
    setError('');
    const imagenes = archivos.filter((f) => f.type.startsWith('image/')).slice(0, 2);
    if (!imagenes.length) return setError('Elegí una foto (JPG, PNG o WEBP).');
    setEnviando(true);
    const supabase = crearClienteNavegador();
    const subidas: string[] = [];
    for (const f of imagenes) {
      const destino = `${usuarioId}/portada/${slug}-${idAleatorio()}.jpg`;
      const blob = await comprimirImagen(f, 1000, 0.85);
      const { error: e } = await supabase.storage.from('prendas').upload(destino, blob, { contentType: 'image/jpeg', cacheControl: '31536000' });
      if (e) {
        if (subidas.length) await supabase.storage.from('prendas').remove(subidas);
        setEnviando(false);
        return setError('No pudimos subir la foto: ' + e.message);
      }
      subidas.push(destino);
    }
    if (!(await guardar(subidas))) await supabase.storage.from('prendas').remove(subidas);
  }

  return (
    <div className="tarjeta flex flex-col gap-2 p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="font-extrabold text-tinta">{nombre}</p>
        <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${elegida ? 'bg-violeta-100 text-violeta-700' : 'bg-lavanda text-carbon-500'}`}>
          {elegida ? 'Elegida' : ilustracion ? 'Ilustración' : sinAutomatica ? 'Sin foto' : 'Automática'}
        </span>
      </div>
      <div className="relative flex aspect-square w-full overflow-hidden rounded-2xl bg-violeta-100">
        {!elegida && ilustracion ? (
          <img src={ilustracion} alt="" className="h-full w-full object-cover" />
        ) : (
          fotos.map((x) => <img key={x} src={urlFoto(x)} alt="" className="h-full min-w-0 flex-1 object-cover" />)
        )}
        {enviando && (
          <span className="absolute inset-0 grid place-items-center bg-white/60 text-violeta">
            <Loader2 className="h-6 w-6 animate-spin" />
          </span>
        )}
      </div>
      <input
        ref={entrada}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          subir(Array.from(e.target.files ?? []));
          e.target.value = '';
        }}
      />
      <button type="button" disabled={enviando} onClick={() => setGaleria(true)} className="btn-primario h-9 text-[13px]">
        <Images className="h-4 w-4" /> Elegir foto
      </button>
      <button type="button" disabled={enviando} onClick={() => entrada.current?.click()} className="btn-secundario h-9 text-[13px]">
        <Upload className="h-4 w-4" /> Subir foto
      </button>
      {elegida && (
        <button
          type="button"
          disabled={enviando}
          onClick={() => guardar(null)}
          className="flex items-center justify-center gap-1 text-[12px] font-bold text-violeta hover:underline"
        >
          <RotateCcw className="h-3.5 w-3.5" /> {ilustracion ? 'Volver a la ilustración' : sinAutomatica ? 'Quitar la foto' : 'Usar la automática'}
        </button>
      )}
      {error && <p className="text-[12px] font-semibold text-error">{error}</p>}
      {galeria && (
        <Galeria
          slug={slug}
          nombre={nombre}
          todasDeEntrada={sinAutomatica}
          onCerrar={() => setGaleria(false)}
          onElegir={async (xs) => {
            if (await guardar(xs)) setGaleria(false);
          }}
          enviando={enviando}
        />
      )}
    </div>
  );
}

/** Galería de fotos de prendas publicadas: tocar 1 o 2 fotos y Usar */
function Galeria({
  slug,
  nombre,
  todasDeEntrada,
  onCerrar,
  onElegir,
  enviando,
}: {
  slug: string;
  nombre: string;
  todasDeEntrada: boolean;
  onCerrar: () => void;
  onElegir: (fotos: string[]) => void;
  enviando: boolean;
}) {
  const [buscar, setBuscar] = useState('');
  const [todas, setTodas] = useState(todasDeEntrada);
  const [prendas, setPrendas] = useState<FotoPrenda[] | null>(null);
  const [error, setError] = useState('');
  const [marcadas, setMarcadas] = useState<string[]>([]);

  useEffect(() => {
    let vigente = true;
    const t = setTimeout(async () => {
      const r = await fotosDePrendas(slug, buscar, todas);
      if (!vigente) return;
      setError(r.error ?? '');
      setPrendas(r.prendas ?? []);
    }, 300);
    return () => {
      vigente = false;
      clearTimeout(t);
    };
  }, [slug, buscar, todas]);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onCerrar();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onCerrar]);

  const alternar = (f: string) => setMarcadas((xs) => (xs.includes(f) ? xs.filter((x) => x !== f) : [...xs, f].slice(-2)));

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-tinta/50 md:items-center" onClick={onCerrar}>
      <div
        className="flex max-h-[88vh] w-full max-w-3xl flex-col rounded-t-[28px] bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))] md:rounded-[28px]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between gap-2">
          <p className="text-lg font-extrabold text-tinta">Foto para {nombre}</p>
          <button type="button" onClick={onCerrar} aria-label="Cerrar" className="grid h-9 w-9 place-items-center rounded-full bg-lavanda text-violeta">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <label className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-carbon-300" />
            <input value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="Buscar por título" className="campo h-10 w-full pl-9" />
          </label>
          {!todasDeEntrada && (
            <button type="button" onClick={() => setTodas((x) => !x)} className={`chip h-10 px-3 text-[13px] ${todas ? 'chip-activo' : ''}`}>
              {todas ? 'Todas las categorías' : `Solo ${nombre}`}
            </button>
          )}
        </div>
        <p className="mb-2 text-[12px] text-carbon-500">Tocá 1 o 2 fotos. Con 2, se ven lado a lado.</p>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {prendas === null ? (
            <div className="grid h-40 place-items-center text-violeta">
              <Loader2 className="h-6 w-6 animate-spin" />
            </div>
          ) : error ? (
            <p className="text-sm text-error">{error}</p>
          ) : prendas.length === 0 ? (
            <p className="py-8 text-center text-sm text-carbon-500">No hay prendas publicadas con ese título.</p>
          ) : (
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6">
              {prendas.flatMap((p) =>
                p.fotos.map((f, i) => {
                  const n = marcadas.indexOf(f);
                  return (
                    <button
                      key={f}
                      type="button"
                      onClick={() => alternar(f)}
                      title={p.titulo}
                      className={`relative aspect-square overflow-hidden rounded-xl ring-2 transition ${n >= 0 ? 'ring-violeta' : 'ring-transparent hover:ring-violeta-200'}`}
                    >
                      <img src={urlFoto(f)} alt={i === 0 ? p.titulo : ''} loading="lazy" className="h-full w-full object-cover" />
                      {n >= 0 && (
                        <span className="absolute right-1 top-1 grid h-6 w-6 place-items-center rounded-full bg-violeta text-[12px] font-extrabold text-white">
                          {marcadas.length > 1 ? n + 1 : <Check className="h-4 w-4" />}
                        </span>
                      )}
                      {i === 0 && (
                        <span className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/60 px-1.5 pb-1 pt-3 text-left text-[10px] font-semibold text-white">
                          {p.titulo}
                        </span>
                      )}
                    </button>
                  );
                }),
              )}
            </div>
          )}
        </div>
        <div className="mt-3 flex items-center justify-end gap-2 border-t border-violeta-100 pt-3">
          <button type="button" onClick={onCerrar} className="btn-secundario h-10 px-4 text-[13px]">
            Cancelar
          </button>
          <button
            type="button"
            disabled={!marcadas.length || enviando}
            onClick={() => onElegir(marcadas)}
            className="btn-primario h-10 px-5 text-[13px]"
          >
            {enviando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
            Usar {marcadas.length === 2 ? 'estas 2 fotos' : 'esta foto'}
          </button>
        </div>
      </div>
    </div>
  );
}
