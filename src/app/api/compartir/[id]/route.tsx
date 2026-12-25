import { ImageResponse } from 'next/og';
import { crearClienteServidor } from '@/lib/supabase/server';
import { urlFoto } from '@/lib/storage';
import { precioConCampana } from '@/lib/campanas';
import { gs } from '@/lib/format';
import type { Prenda } from '@/lib/tipos';
import { textoTalle } from '@/lib/catalogo';

export const dynamic = 'force-dynamic';

// Manrope (la letra de la app) en negrita, desde Google Fonts; si no carga, sale con la letra por defecto
let fuente: Promise<ArrayBuffer | null> | null = null;
function cargarFuente() {
  fuente ??= fetch('https://fonts.googleapis.com/css2?family=Manrope:wght@800', { headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 6.1)' } })
    .then((r) => r.text())
    .then((css) => {
      const url = css.match(/src: url\((.+?)\) format\('(?:truetype|opentype)'\)/)?.[1];
      return url ? fetch(url).then((r) => r.arrayBuffer()) : null;
    })
    .catch(() => {
      fuente = null;
      return null;
    });
  return fuente;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Imagen 9:16 (1080×1920) para compartir un producto en historias de Instagram o estados de WhatsApp
 * (Pasamanos Social, rediseño de Ángel): foto, nombre, precio, tienda y el link para comprar en Pasamanos.
 */
export async function GET(req: Request, { params }: { params: { id: string } }) {
  if (!UUID.test(params.id) || !process.env.NEXT_PUBLIC_SUPABASE_URL) return new Response('No encontrado', { status: 404 });
  const supabase = crearClienteServidor();
  const { data } = await supabase.from('catalogo').select('*').eq('id', params.id).maybeSingle();
  const p = data as Prenda | null;
  if (!p) return new Response('No encontrado', { status: 404 });
  const { data: t } = p.vendedor_alias ? await supabase.from('tiendas').select('foto_perfil').eq('id', p.vendedor_id).maybeSingle() : { data: null };
  const codigo = new URL(req.url).searchParams.get('c');
  const sitio = (process.env.NEXT_PUBLIC_SITE_URL || 'https://www.pasamanos.com.py').replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
  const link = codigo && /^[a-zA-Z0-9]{8}$/.test(codigo) ? `${sitio}/s/${codigo}` : `${sitio}/prenda/${p.id.slice(0, 8)}`;
  const c = precioConCampana(p);
  const tachado = c.antes ?? (p.precio_original_gs && p.precio_original_gs > c.precio ? p.precio_original_gs : null);
  const alias = p.vendedor_alias || 'Pasamanos';
  const manrope = await cargarFuente();

  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', background: 'linear-gradient(180deg, #8A3BD8 0%, #6A17BD 45%, #33076A 100%)', padding: 64, color: 'white', fontFamily: manrope ? 'Manrope' : 'sans-serif' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 24 }}>
          {t?.foto_perfil ? (
            <img alt="" src={urlFoto(t.foto_perfil)} width={110} height={110} style={{ borderRadius: 999, border: '6px solid white', objectFit: 'cover' }} />
          ) : (
            <div style={{ width: 110, height: 110, borderRadius: 999, background: '#C6F30F', color: '#241B30', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 56, fontWeight: 800 }}>
              {alias.trim().charAt(0).toUpperCase()}
            </div>
          )}
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <div style={{ fontSize: 50, fontWeight: 800 }}>{alias}</div>
            <div style={{ fontSize: 32, opacity: 0.8 }}>en Pasamanos</div>
          </div>
        </div>
        <div style={{ display: 'flex', marginTop: 48, flex: 1, borderRadius: 48, overflow: 'hidden', background: '#F3E8FD' }}>
          <img alt="" src={urlFoto(p.fotos?.[0])} width={952} height={1150} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', marginTop: 44 }}>
          <div style={{ fontSize: 58, fontWeight: 800, lineHeight: 1.1 }}>{p.titulo.slice(0, 60)}</div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 24, marginTop: 14 }}>
            <div style={{ fontSize: 84, fontWeight: 800, color: '#C6F30F' }}>{gs(c.precio)}</div>
            {tachado ? <div style={{ fontSize: 44, opacity: 0.7, textDecoration: 'line-through' }}>{gs(tachado)}</div> : null}
          </div>
          <div style={{ fontSize: 34, opacity: 0.85, marginTop: 6 }}>{textoTalle(p.talle)}</div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', marginTop: 40, background: 'white', color: '#6F1DBE', borderRadius: 999, padding: '26px 32px', fontSize: 34, fontWeight: 800, whiteSpace: 'nowrap' }}>
          {`Comprala en ${link}`}
        </div>
      </div>
    ),
    {
      width: 1080,
      height: 1920,
      headers: { 'Cache-Control': 'public, max-age=300' },
      fonts: manrope ? [{ name: 'Manrope', data: manrope, weight: 800, style: 'normal' }] : undefined,
    },
  );
}
