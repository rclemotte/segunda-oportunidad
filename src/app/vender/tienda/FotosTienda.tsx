'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Camera, ImagePlus, Loader2, Trash2 } from 'lucide-react';
import { crearClienteNavegador } from '@/lib/supabase/client';
import { comprimirImagen, idAleatorio } from '@/lib/imagen';
import { urlFoto } from '@/lib/storage';
import { Aviso } from '@/components/ui/Aviso';
import { AvatarTienda } from '@/components/AvatarTienda';
import { guardarFotosTienda } from '../actions';

type Cual = 'perfil' | 'portada';

/**
 * Foto de perfil y portada de la tienda (0068). Se ven como en la página de la tienda y se guardan al elegirlas.
 * Van al bucket `prendas`, en <user_id>/tienda/.
 */
export function FotosTienda({ usuarioId, alias, perfil: perfilInicial, portada: portadaInicial }: { usuarioId: string; alias: string; perfil: string | null; portada: string | null }) {
  const [fotos, setFotos] = useState<Record<Cual, string | null>>({ perfil: perfilInicial, portada: portadaInicial });
  const [subiendo, setSubiendo] = useState<Cual | null>(null);
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');
  const entradas = { perfil: useRef<HTMLInputElement>(null), portada: useRef<HTMLInputElement>(null) };
  const router = useRouter();

  async function cambiar(cual: Cual, archivo: File | null | undefined) {
    if (!archivo) return;
    setError('');
    setOk('');
    if (!archivo.type.startsWith('image/')) return setError('Elegí una imagen (JPG, PNG o WEBP).');
    setSubiendo(cual);
    const supabase = crearClienteNavegador();
    const destino = `${usuarioId}/tienda/${cual}-${idAleatorio()}.jpg`;
    const blob = await comprimirImagen(archivo, cual === 'perfil' ? 600 : 1800, 0.86);
    const { error: e } = await supabase.storage.from('prendas').upload(destino, blob, { contentType: 'image/jpeg', cacheControl: '31536000' });
    if (e) {
      setSubiendo(null);
      return setError('No pudimos subir la foto: ' + e.message);
    }
    const r = await guardarFotosTienda({ [cual]: destino });
    setSubiendo(null);
    if (r.error) {
      await supabase.storage.from('prendas').remove([destino]);
      return setError(r.error);
    }
    const anterior = fotos[cual];
    if (anterior) supabase.storage.from('prendas').remove([anterior]).catch(() => {});
    setFotos((f) => ({ ...f, [cual]: destino }));
    setOk(cual === 'perfil' ? 'Listo: cambiamos tu foto de perfil.' : 'Listo: cambiamos la portada de tu tienda.');
    router.refresh();
  }

  async function quitar(cual: Cual) {
    setError('');
    setOk('');
    setSubiendo(cual);
    const r = await guardarFotosTienda({ [cual]: null });
    setSubiendo(null);
    if (r.error) return setError(r.error);
    const anterior = fotos[cual];
    if (anterior) crearClienteNavegador().storage.from('prendas').remove([anterior]).catch(() => {});
    setFotos((f) => ({ ...f, [cual]: null }));
    router.refresh();
  }

  const elegir = (cual: Cual) => entradas[cual].current?.click();

  return (
    <section id="fotos" className="tarjeta scroll-mt-20 overflow-hidden p-0">
      {(['perfil', 'portada'] as Cual[]).map((c) => (
        <input
          key={c}
          ref={entradas[c]}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/*"
          className="hidden"
          onChange={(e) => {
            cambiar(c, e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      ))}

      {/* Vista previa: igual que el encabezado de la página de la tienda */}
      <button
        type="button"
        onClick={() => elegir('portada')}
        disabled={!!subiendo}
        className="group relative block h-32 w-full overflow-hidden bg-degrade-violeta md:h-40"
        aria-label="Cambiar la portada"
      >
        {fotos.portada && <img src={urlFoto(fotos.portada)} alt="" className="absolute inset-0 h-full w-full object-cover" />}
        <span className="absolute right-3 top-3 inline-flex items-center gap-1.5 rounded-xl bg-white/95 px-3 py-1.5 text-[12px] font-bold text-violeta shadow-sm">
          {subiendo === 'portada' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ImagePlus className="h-3.5 w-3.5" />}
          {fotos.portada ? 'Cambiar portada' : 'Subir portada'}
        </span>
      </button>
      <div className="relative px-4 pb-5">
        <button
          type="button"
          onClick={() => elegir('perfil')}
          disabled={!!subiendo}
          className="absolute -top-10 left-4 h-20 w-20"
          aria-label="Cambiar la foto de perfil"
        >
          <AvatarTienda alias={alias} foto={fotos.perfil} className="h-20 w-20 rounded-full border-4 border-white bg-lila text-3xl text-violeta shadow-tarjeta" />
          <span className="absolute -bottom-0.5 -right-0.5 grid h-8 w-8 place-items-center rounded-full border-2 border-white bg-violeta text-white">
            {subiendo === 'perfil' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
          </span>
        </button>
        <div className="pl-24 pt-2">
          <p className="font-extrabold text-tinta">Foto de perfil y portada</p>
          <p className="text-[12px] text-carbon-500">Tocá la foto o la portada para cambiarlas. Se guardan solas.</p>
        </div>
        <p className="mt-3 text-[12px] text-carbon-500">
          Perfil: tu logo, cuadrado. Portada: una foto horizontal de tu local o tus productos (mejor 1500 × 500). Sin teléfonos, links ni datos de contacto.
        </p>
        {(fotos.perfil || fotos.portada) && (
          <div className="mt-2 flex flex-wrap gap-3 text-[12px] font-bold">
            {fotos.perfil && (
              <button type="button" onClick={() => quitar('perfil')} disabled={!!subiendo} className="inline-flex items-center gap-1 text-carbon-500 hover:text-error">
                <Trash2 className="h-3.5 w-3.5" /> Quitar foto de perfil
              </button>
            )}
            {fotos.portada && (
              <button type="button" onClick={() => quitar('portada')} disabled={!!subiendo} className="inline-flex items-center gap-1 text-carbon-500 hover:text-error">
                <Trash2 className="h-3.5 w-3.5" /> Quitar portada (vuelven las fotos de tus productos)
              </button>
            )}
          </div>
        )}
        {error && <div className="mt-3"><Aviso tipo="error">{error}</Aviso></div>}
        {ok && <div className="mt-3"><Aviso tipo="ok">{ok}</Aviso></div>}
      </div>
    </section>
  );
}
