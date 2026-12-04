'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Check, Copy, Loader2 } from 'lucide-react';
import { Aviso } from '@/components/ui/Aviso';
import { guardarTienda } from '../actions';

/** Misma regla que public.slugificar: minúsculas, sin tildes, solo letras, números y guiones */
function slugificar(t: string) {
  return t
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+/, '');
}

export function FormTienda({ base, slug: slugInicial, descripcion: descInicial }: { base: string; slug: string; descripcion: string }) {
  const [slug, setSlug] = useState(slugInicial);
  const [descripcion, setDescripcion] = useState(descInicial);
  const [error, setError] = useState('');
  const [ok, setOk] = useState(false);
  const [copiado, setCopiado] = useState(false);
  const [pendiente, start] = useTransition();
  const router = useRouter();
  const url = `${base}/tienda/${slugInicial}`;

  const guardar = () =>
    start(async () => {
      setError('');
      setOk(false);
      const r = await guardarTienda(slug.replace(/-+$/, ''), descripcion);
      if (r.error) return setError(r.error);
      if (r.slug) setSlug(r.slug);
      setOk(true);
      router.refresh();
    });

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    } catch {
      /* el navegador no dejó copiar */
    }
  };

  return (
    <div className="space-y-4">
      <section className="tarjeta space-y-3 p-5">
        <p className="etiqueta-campo">Tu link para compartir</p>
        <div className="flex items-center gap-2 rounded-2xl bg-fondo p-3">
          <span className="min-w-0 flex-1 truncate font-bold text-violeta">{url.replace(/^https?:\/\//, '')}</span>
          <button type="button" onClick={copiar} className="btn-secundario h-9 shrink-0 px-3 text-[13px]">
            {copiado ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} {copiado ? 'Copiado' : 'Copiar'}
          </button>
        </div>
        <p className="text-[12px] text-carbon-500">Ponelo en la bio de Instagram, en tu estado de WhatsApp o en tus historias.</p>
      </section>

      <section className="tarjeta space-y-4 p-5">
        <label className="block">
          <span className="etiqueta-campo">Dirección de tu tienda</span>
          <div className="flex items-center overflow-hidden rounded-2xl border border-carbon/10 bg-white">
            <span className="shrink-0 pl-4 text-sm text-carbon-500">/tienda/</span>
            <input
              className="h-12 min-w-0 flex-1 bg-transparent pr-4 text-sm font-bold text-violeta outline-none"
              value={slug}
              onChange={(e) => setSlug(slugificar(e.target.value))}
              maxLength={40}
              placeholder="mi-tienda"
            />
          </div>
          <span className="mt-1 block text-[12px] text-carbon-500">Entre 3 y 40 letras o números. Si la cambiás, el link anterior deja de funcionar.</span>
        </label>
        <label className="block">
          <span className="etiqueta-campo">Presentación (opcional)</span>
          <textarea
            className="campo h-24 py-3"
            value={descripcion}
            onChange={(e) => setDescripcion(e.target.value)}
            maxLength={300}
            placeholder="Ej. Ropa importada para mujer, talles S a XXL. Envíos a todo el país."
          />
          <span className="mt-1 block text-right text-[11px] text-carbon-500">{descripcion.length}/300</span>
        </label>
      </section>

      {error && <Aviso tipo="error">{error}</Aviso>}
      {ok && <Aviso tipo="ok">Guardamos los datos de tu tienda.</Aviso>}
      <button className="btn-primario w-full" onClick={guardar} disabled={pendiente || slug.length < 3}>
        {pendiente && <Loader2 className="h-5 w-5 animate-spin" />} Guardar
      </button>
    </div>
  );
}
