'use client';

import { useState } from 'react';
import { Check, Copy, Download, Instagram, Loader2, MessageCircle, Share2, X } from 'lucide-react';
import { crearClienteNavegador } from '@/lib/supabase/client';

type Fuente = 'instagram' | 'whatsapp' | 'facebook' | 'otro';

/**
 * Pasamanos Social (0075): compartir un producto o una tienda con un enlace que mide clics, carritos y compras.
 * Instagram: imagen 9:16 lista para la historia (con el menú del celular) y el link copiado para el sticker "Enlace".
 * La compra siempre se hace en Pasamanos.
 */
export function HojaCompartir({
  vendedorId,
  prendaId,
  titulo,
  texto,
  boton,
}: {
  vendedorId: string;
  prendaId?: string;
  titulo: string;
  /** Texto del mensaje, sin el link */
  texto: string;
  /** El botón que abre la hoja */
  boton: (abrir: () => void) => React.ReactNode;
}) {
  const [abierta, setAbierta] = useState(false);
  const [ocupado, setOcupado] = useState<Fuente | 'imagen' | null>(null);
  const [aviso, setAviso] = useState('');

  async function enlace(fuente: Fuente) {
    const base = window.location.origin;
    try {
      const { data, error } = await crearClienteNavegador().rpc('crear_enlace', { p_vendedor: vendedorId, p_prenda: prendaId ?? null, p_fuente: fuente });
      if (!error && typeof data === 'string') return { url: `${base}/s/${data}`, codigo: data };
    } catch {
      /* sin la migración 0075: link común */
    }
    return { url: window.location.href.split('?')[0], codigo: null as string | null };
  }

  async function copiar(t: string) {
    try {
      await navigator.clipboard.writeText(t);
      return true;
    } catch {
      return false;
    }
  }

  async function imagenDe(codigo: string | null) {
    const r = await fetch(`/api/compartir/${prendaId}${codigo ? `?c=${codigo}` : ''}`);
    if (!r.ok) throw new Error('imagen');
    const blob = await r.blob();
    return new File([blob], 'pasamanos-historia.png', { type: 'image/png' });
  }

  async function instagram() {
    setOcupado('instagram');
    setAviso('');
    const { url, codigo } = await enlace('instagram');
    const copiado = await copiar(url);
    try {
      if (prendaId) {
        const archivo = await imagenDe(codigo);
        if (navigator.canShare?.({ files: [archivo] })) {
          await navigator.share({ files: [archivo], title: titulo });
          setAviso(copiado ? 'Elegí Instagram → Historia y pegá el link con el sticker "Enlace" (ya está copiado).' : `Elegí Instagram → Historia y agregá el sticker "Enlace" con: ${url}`);
        } else {
          descargar(archivo);
          setAviso(`Descargamos la imagen para tu historia. ${copiado ? 'El link ya está copiado' : `El link es ${url}`}: pegalo con el sticker "Enlace".`);
        }
      } else {
        setAviso(copiado ? 'Link copiado. En tu historia de Instagram, pegalo con el sticker "Enlace".' : `Usá este link en el sticker "Enlace": ${url}`);
      }
    } catch {
      setAviso(copiado ? 'Link copiado. En tu historia de Instagram, pegalo con el sticker "Enlace".' : url);
    }
    setOcupado(null);
  }

  function descargar(archivo: File) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(archivo);
    a.download = archivo.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  async function whatsapp() {
    setOcupado('whatsapp');
    const { url } = await enlace('whatsapp');
    setOcupado(null);
    window.open(`https://wa.me/?text=${encodeURIComponent(`${texto} ${url}`)}`, '_blank', 'noopener');
  }

  async function facebook() {
    setOcupado('facebook');
    const { url } = await enlace('facebook');
    setOcupado(null);
    window.open(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`, '_blank', 'noopener');
  }

  async function otro() {
    setOcupado('otro');
    setAviso('');
    const { url } = await enlace('otro');
    setOcupado(null);
    if (navigator.share) {
      try {
        await navigator.share({ title: titulo, text: texto, url });
      } catch {
        /* canceló */
      }
      return;
    }
    setAviso((await copiar(url)) ? 'Link copiado.' : url);
  }

  async function soloImagen() {
    setOcupado('imagen');
    const { codigo } = await enlace('instagram');
    try {
      descargar(await imagenDe(codigo));
    } catch {
      setAviso('No pudimos armar la imagen. Probá de nuevo.');
    }
    setOcupado(null);
  }

  const opcion = 'flex items-center gap-3 rounded-2xl px-3 py-3 text-left font-bold text-tinta hover:bg-lavanda/60 disabled:opacity-60';
  const icono = 'grid h-11 w-11 shrink-0 place-items-center rounded-full text-white';
  const cargando = (f: string) => (ocupado === f ? <Loader2 className="h-5 w-5 animate-spin" /> : null);

  return (
    <>
      {boton(() => {
        setAviso('');
        setAbierta(true);
      })}
      {abierta && (
        <div className="fixed inset-0 z-[70] flex items-end justify-center bg-tinta/50 md:items-center" onClick={() => setAbierta(false)}>
          <div
            className="w-full max-w-md rounded-t-[28px] bg-white p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] md:rounded-[28px]"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-label="Compartir"
          >
            <div className="mb-2 flex items-center justify-between">
              <p className="text-lg font-extrabold text-tinta">Compartir</p>
              <button type="button" onClick={() => setAbierta(false)} className="grid h-9 w-9 place-items-center rounded-full hover:bg-lavanda" aria-label="Cerrar">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="grid gap-1">
              <button type="button" disabled={!!ocupado} onClick={instagram} className={opcion}>
                <span className={`${icono} bg-[linear-gradient(45deg,#F58529,#DD2A7B,#8134AF)]`}>{cargando('instagram') ?? <Instagram className="h-5 w-5" />}</span>
                <span>
                  Historia de Instagram
                  <span className="block text-[12px] font-normal text-carbon-500">{prendaId ? 'Imagen vertical lista + link para el sticker' : 'Link para el sticker "Enlace"'}</span>
                </span>
              </button>
              <button type="button" disabled={!!ocupado} onClick={whatsapp} className={opcion}>
                <span className={`${icono} bg-[#25D366]`}>{cargando('whatsapp') ?? <MessageCircle className="h-5 w-5" />}</span>
                WhatsApp
              </button>
              <button type="button" disabled={!!ocupado} onClick={facebook} className={opcion}>
                <span className={`${icono} bg-[#1877F2] text-[20px] font-extrabold`}>{cargando('facebook') ?? 'f'}</span>
                Facebook
              </button>
              <button type="button" disabled={!!ocupado} onClick={otro} className={opcion}>
                <span className={`${icono} bg-violeta`}>{cargando('otro') ?? (typeof navigator !== 'undefined' && 'share' in navigator ? <Share2 className="h-5 w-5" /> : <Copy className="h-5 w-5" />)}</span>
                Copiar link u otras apps
              </button>
              {prendaId && (
                <button type="button" disabled={!!ocupado} onClick={soloImagen} className={opcion}>
                  <span className={`${icono} bg-lima text-tinta`}>{cargando('imagen') ?? <Download className="h-5 w-5" />}</span>
                  Descargar imagen para historia
                </button>
              )}
            </div>
            {aviso && (
              <p className="mt-3 flex items-start gap-2 rounded-2xl bg-ok-bg px-3 py-2.5 text-[13px] font-semibold text-ok">
                <Check className="mt-0.5 h-4 w-4 shrink-0" /> {aviso}
              </p>
            )}
            <p className="mt-3 text-center text-[11px] text-carbon-500">Cada link mide clics, carritos y compras. La compra siempre se hace en Pasamanos.</p>
          </div>
        </div>
      )}
    </>
  );
}
