// Recordatorio a vendedores (Admin → Vendedores → Recordatorio, migración 0080).
// Email de agradecimiento que invita a seguir publicando y a renovar lo que sigue
// disponible. Se manda con Resend (lote de hasta 100 por llamada) desde el servidor.
// Variables en Vercel: RESEND_API_KEY y EMAIL_REMITENTE (las mismas de src/lib/avisos.ts).

export type Destinatario = {
  id: string;
  alias: string;
  nombre: string;
  email: string | null;
  telefono: string | null;
  activas: number;
  vencidas: number;
  por_vencer: number;
  vendidas: number;
  ultima_publicacion: string | null;
  /** Sin el pin de retiro en el mapa (0089): no le aparecen Bolt/Uber/Entrega en mano */
  sin_ubicacion?: boolean;
};

export const SEGMENTOS = {
  todos: { nombre: 'Todos los vendedores', nota: 'Vendedores aprobados y no suspendidos.' },
  renovar: { nombre: 'Tienen algo para renovar', nota: 'Con al menos una publicación vencida o que vence en 2 días o menos.' },
  sin_activas: { nombre: 'Sin publicaciones a la vista', nota: 'No tienen ninguna prenda visible hoy en Pasamanos.' },
  sin_ubicacion: { nombre: 'Sin ubicación de retiro', nota: 'No marcaron en el mapa dónde retiramos sus ventas: no les aparecen Bolt, Uber ni Entrega en mano.' },
} as const;
export type Segmento = keyof typeof SEGMENTOS;

export const ASUNTO_PREDETERMINADO = 'Gracias por confiar en Pasamanos 💜';
export const MENSAJE_PREDETERMINADO =
  'Queremos agradecerte por confiar en nosotros y ser parte de Pasamanos. Cada prenda que publicás le da una nueva oportunidad a alguien más.\n\n' +
  'Te recordamos seguir publicando y renovar tus publicaciones si todavía están disponibles: al renovarlas vuelven al principio y más compradores las ven.';

/** Textos de cada grupo: el de ubicación pide marcar el pin; los demás, seguir publicando y renovar. */
export function textosSegmento(seg: Segmento) {
  if (seg === 'sin_ubicacion')
    return {
      asunto: 'Marcá dónde retiramos tus ventas 📍',
      mensaje:
        'Sumamos envíos más rápidos en Pasamanos: Moto Bolt, Uber Envíos y Entrega en mano. Para que los compradores que están cerca de vos puedan elegirlos, necesitamos que marques en el mapa dónde retiramos tus ventas.\n\n' +
        'Lleva un minuto: entrá a Vender, tocá "Marcar mi ubicación", mové el pin hasta tu puerta y guardá. Tu dirección queda con nosotros; el comprador solo ve el punto de retiro después de pagar.',
      tituloCampanita: 'Marcá dónde retiramos tus ventas',
      textoCampanita: 'Sin el punto en el mapa, tus compradores cercanos no ven Moto Bolt, Uber ni Entrega en mano. Lleva un minuto.',
      ruta: '/vender/ubicacion',
    };
  return {
    asunto: ASUNTO_PREDETERMINADO,
    mensaje: MENSAJE_PREDETERMINADO,
    tituloCampanita: '¡Gracias por confiar en Pasamanos!',
    textoCampanita: 'Seguí publicando y renová tus publicaciones si siguen disponibles: vuelven al principio y más compradores las ven.',
    ruta: '/vender/prendas',
  };
}

export function sitio(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || 'https://www.pasamanos.com.py').replace(/\/$/, '');
}

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

export function primerNombre(d: Pick<Destinatario, 'nombre' | 'alias'>): string {
  return (d.nombre || '').trim().split(/\s+/)[0] || d.alias || '';
}

const plural = (n: number, uno: string, varios: string) => (n === 1 ? `1 ${uno}` : `${n} ${varios}`);

/** Frase personal según cómo está su tienda hoy (también para la campanita y WhatsApp). */
export function situacion(d: Destinatario, seg?: Segmento): { texto: string; ruta: string; boton: string } {
  if (seg === 'sin_ubicacion')
    return {
      texto: 'Todavía no marcaste en el mapa dónde retiramos tus ventas. Sin ese punto, los compradores cerca de vos no pueden elegir Moto Bolt, Uber Envíos ni Entrega en mano.',
      ruta: '/vender/ubicacion',
      boton: 'Marcar mi ubicación',
    };
  const renovar = d.vencidas + d.por_vencer;
  if (d.vencidas > 0)
    return {
      texto: `Hoy tenés ${plural(d.vencidas, 'publicación vencida que ya no ven los compradores', 'publicaciones vencidas que ya no ven los compradores')}${d.por_vencer ? ` y ${plural(d.por_vencer, 'que vence pronto', 'que vencen pronto')}` : ''}. Si siguen disponibles, renovalas con un toque.`,
      ruta: '/vender/prendas?ver=vencidas',
      boton: renovar === 1 ? 'Renovar mi publicación' : 'Renovar mis publicaciones',
    };
  if (d.por_vencer > 0)
    return {
      texto: `${d.por_vencer === 1 ? 'Tenés 1 publicación que vence' : `Tenés ${d.por_vencer} publicaciones que vencen`} en los próximos días. Renovala${d.por_vencer === 1 ? '' : 's'} para que siga${d.por_vencer === 1 ? '' : 'n'} a la vista.`,
      ruta: '/vender/prendas?ver=por-vencer',
      boton: d.por_vencer === 1 ? 'Renovar mi publicación' : 'Renovar mis publicaciones',
    };
  if (d.activas > 0)
    return {
      texto: `Tenés ${plural(d.activas, 'prenda a la vista', 'prendas a la vista')}. ¿Tenés algo más en el ropero? Cuantas más prendas publicás, más visitas recibe tu tienda.`,
      ruta: '/vender/publicar',
      boton: 'Publicar otra prenda',
    };
  return {
    texto: 'Hoy no tenés prendas a la vista. Publicar es gratis y lleva un minuto: sacale una foto, poné el precio y listo.',
    ruta: '/vender/publicar',
    boton: 'Publicar una prenda',
  };
}

export function htmlRecordatorio(d: Destinatario, mensaje: string, seg?: Segmento): string {
  const s = situacion(d, seg);
  const nombre = primerNombre(d);
  const parrafos = mensaje
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p style="margin:0 0 12px;color:#241B30;font-size:15px;line-height:1.55">${esc(p).replace(/\n/g, '<br>')}</p>`)
    .join('');
  const secundario =
    s.ruta === '/vender/publicar'
      ? { texto: 'Ver mis prendas', ruta: '/vender/prendas' }
      : { texto: 'Publicar algo nuevo', ruta: '/vender/publicar' };
  return `<!doctype html><html lang="es"><body style="margin:0;background:#FBF7FE;font-family:Manrope,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#FBF7FE;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:24px;padding:28px">
<tr><td><img src="${sitio()}/marca/logo.png" alt="Pasamanos" height="32" style="display:block;height:32px"></td></tr>
<tr><td style="padding-top:20px;color:#33076A;font-size:24px;font-weight:800;line-height:1.25">¡Gracias por confiar en nosotros${nombre ? `, ${esc(nombre)}` : ''}! 💜</td></tr>
<tr><td style="padding-top:14px">${parrafos}</td></tr>
<tr><td style="padding-top:4px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F3E8FD;border-radius:16px"><tr><td style="padding:16px 18px">
<p style="margin:0 0 4px;color:#6F1DBE;font-size:12px;font-weight:800;letter-spacing:.04em">TU TIENDA${d.alias ? ` · ${esc(d.alias.toUpperCase())}` : ''}</p>
<p style="margin:0;color:#241B30;font-size:14px;line-height:1.5">${esc(s.texto)}</p>
</td></tr></table></td></tr>
<tr><td style="padding-top:20px">
<a href="${esc(sitio() + s.ruta)}" style="display:inline-block;background:#6F1DBE;color:#ffffff;text-decoration:none;font-weight:800;font-size:15px;padding:14px 22px;border-radius:14px">${esc(s.boton)}</a>
<a href="${esc(sitio() + secundario.ruta)}" style="display:inline-block;margin-left:8px;color:#6F1DBE;text-decoration:underline;font-weight:700;font-size:14px;padding:14px 4px">${esc(secundario.texto)}</a>
</td></tr>
<tr><td style="padding-top:24px;color:#6B6475;font-size:13px;line-height:1.5">Un abrazo,<br><b>El equipo de Pasamanos</b></td></tr>
<tr><td style="padding-top:20px;color:#9a9a9a;font-size:11px;line-height:1.5">Te llega porque tenés una tienda en Pasamanos. ¿Dudas? Escribinos a info@pasamanos.com.py o por WhatsApp al +595 973 795000.</td></tr>
</table></td></tr></table></body></html>`;
}

/** Texto para mandar por WhatsApp a mano desde el panel. */
export function textoWhatsapp(d: Destinatario, seg?: Segmento): string {
  const s = situacion(d, seg);
  const nombre = primerNombre(d);
  return [
    `¡Hola${nombre ? ` ${nombre}` : ''}! Te escribimos de Pasamanos 💜`,
    seg === 'sin_ubicacion'
      ? 'Sumamos Moto Bolt, Uber Envíos y Entrega en mano. Para que tus compradores cercanos puedan elegirlos, marcá en el mapa dónde retiramos tus ventas (lleva un minuto).'
      : 'Gracias por confiar en nosotros. Te recordamos seguir publicando y renovar tus publicaciones si siguen disponibles.',
    s.texto,
    `${sitio()}${s.ruta}`,
  ].join('\n\n');
}

/** Manda los emails en lotes de 100 con la API batch de Resend. Devuelve cuántos salieron. */
export async function enviarRecordatorios(
  lista: Destinatario[],
  asunto: string,
  mensaje: string,
  paraPrueba?: string,
  seg?: Segmento,
): Promise<{ enviados: number; error?: string }> {
  const clave = process.env.RESEND_API_KEY;
  if (!clave) return { enviados: 0, error: 'Falta RESEND_API_KEY en Vercel: no se mandaron emails.' };
  const de = process.env.EMAIL_REMITENTE || 'Pasamanos <noreply@pasamanos.com.py>';
  const emails = lista
    .filter((d) => paraPrueba || d.email)
    .map((d) => ({
      from: de,
      to: [paraPrueba || d.email!],
      reply_to: 'info@pasamanos.com.py',
      subject: paraPrueba ? `[Prueba] ${asunto}` : asunto,
      html: htmlRecordatorio(d, mensaje, seg),
    }));
  let enviados = 0;
  for (let i = 0; i < emails.length; i += 100) {
    const lote = emails.slice(i, i + 100);
    try {
      const r = await fetch('https://api.resend.com/emails/batch', {
        method: 'POST',
        headers: { Authorization: `Bearer ${clave}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(lote),
        signal: AbortSignal.timeout(20000),
      });
      if (!r.ok) {
        const t = await r.text();
        console.error('[recordatorio] Resend respondió', r.status, t);
        return { enviados, error: `Resend respondió ${r.status}. Se mandaron ${enviados} de ${emails.length}.` };
      }
      enviados += lote.length;
    } catch (e) {
      console.error('[recordatorio] no se pudo enviar', e instanceof Error ? e.message : e);
      return { enviados, error: `No se pudo conectar con Resend. Se mandaron ${enviados} de ${emails.length}.` };
    }
    if (i + 100 < emails.length) await new Promise((r) => setTimeout(r, 600));
  }
  return { enviados };
}
