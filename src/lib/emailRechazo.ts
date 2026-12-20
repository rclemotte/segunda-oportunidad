// Email al vendedor cuando el equipo rechaza una publicación (Admin → Prendas → Rechazar, 0085).
// Se manda con Resend desde el servidor (mismas variables que src/lib/recordatorio.ts).
// Si falta RESEND_API_KEY o el vendedor no tiene email, se omite: el aviso en la campanita igual queda.

import { sitio } from './recordatorio';

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

export function htmlRechazo(nombre: string, titulo: string, motivo: string): string {
  const parrafos = motivo
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p style="margin:0 0 10px;color:#241B30;font-size:15px;line-height:1.55">${esc(p).replace(/\n/g, '<br>')}</p>`)
    .join('');
  return `<!doctype html><html lang="es"><body style="margin:0;background:#FBF7FE;font-family:Manrope,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#FBF7FE;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:24px;padding:28px">
<tr><td><img src="${sitio()}/marca/logo.png" alt="Pasamanos" height="32" style="display:block;height:32px"></td></tr>
<tr><td style="padding-top:20px;color:#33076A;font-size:22px;font-weight:800;line-height:1.25">Hola${nombre ? ` ${esc(nombre)}` : ''}, no pudimos aprobar tu publicación</td></tr>
<tr><td style="padding-top:10px;color:#6B6475;font-size:14px">«${esc(titulo)}»</td></tr>
<tr><td style="padding-top:14px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F3E8FD;border-radius:16px"><tr><td style="padding:16px 18px">
<p style="margin:0 0 6px;color:#6F1DBE;font-size:12px;font-weight:800;letter-spacing:.04em">MOTIVO</p>
${parrafos}
</td></tr></table></td></tr>
<tr><td style="padding-top:20px">
<a href="${esc(sitio())}/vender/publicar" style="display:inline-block;background:#6F1DBE;color:#ffffff;text-decoration:none;font-weight:800;font-size:15px;padding:14px 22px;border-radius:14px">Publicar de nuevo</a>
<a href="${esc(sitio())}/vender/prendas?ver=rechazadas" style="display:inline-block;margin-left:8px;color:#6F1DBE;text-decoration:underline;font-weight:700;font-size:14px;padding:14px 4px">Ver mis prendas</a>
</td></tr>
<tr><td style="padding-top:24px;color:#6B6475;font-size:13px;line-height:1.5">Un abrazo,<br><b>El equipo de Pasamanos</b></td></tr>
<tr><td style="padding-top:20px;color:#9a9a9a;font-size:11px;line-height:1.5">Te llega porque tenés una tienda en Pasamanos. ¿Dudas? Escribinos a info@pasamanos.com.py o por WhatsApp al +595 973 795000.</td></tr>
</table></td></tr></table></body></html>`;
}

/** Devuelve true si Resend aceptó el email. Nunca lanza. */
export async function enviarEmailRechazo(para: string, nombre: string, titulo: string, motivo: string): Promise<boolean> {
  const clave = process.env.RESEND_API_KEY;
  if (!clave || !para) return false;
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${clave}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: process.env.EMAIL_REMITENTE || 'Pasamanos <noreply@pasamanos.com.py>',
        to: [para],
        reply_to: 'info@pasamanos.com.py',
        subject: `No pudimos aprobar tu publicación «${titulo.slice(0, 60)}»`,
        html: htmlRechazo(nombre, titulo, motivo),
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) console.error('[rechazo] Resend respondió', r.status, await r.text());
    return r.ok;
  } catch (e) {
    console.error('[rechazo] no se pudo enviar', e instanceof Error ? e.message : e);
    return false;
  }
}
