// Avisos por email a los administradores (pedido de Riccardo, 2026-12-09):
// un email por cada situación que necesita que un admin haga algo.
//
// Se mandan con Resend (https://resend.com) desde el servidor. Variables en Vercel:
//   RESEND_API_KEY       clave de la API de Resend (re_...). Sin ella no se manda nada.
//   AVISOS_ADMIN_EMAILS  destinatarios separados por coma.
//   EMAIL_REMITENTE      opcional; por defecto "Pasamanos <avisos@pasamanos.com.py>"
//                        (el dominio tiene que estar verificado en Resend).
// Si falta algo, el aviso se omite sin romper la acción del usuario.


type Aviso = {
  asunto: string;
  titulo: string;
  lineas: (string | [string, string])[]; // texto suelto o [etiqueta, valor]
  boton?: { texto: string; ruta: string };
};

const LOGO = 'https://segunda-oportunidad-blue.vercel.app/marca/logo.png';

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

function sitio(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || 'https://www.pasamanos.com.py').replace(/\/$/, '');
}

export function htmlAviso(a: Aviso): string {
  const filas = a.lineas
    .map((l) =>
      Array.isArray(l)
        ? `<tr><td style="padding:6px 0;color:#6b6b6b;font-size:13px;width:38%;vertical-align:top">${esc(l[0])}</td><td style="padding:6px 0;color:#2B2B2B;font-size:14px;font-weight:700">${esc(l[1])}</td></tr>`
        : `<tr><td colspan="2" style="padding:6px 0;color:#2B2B2B;font-size:14px">${esc(l)}</td></tr>`,
    )
    .join('');
  const boton = a.boton
    ? `<a href="${esc(sitio() + a.boton.ruta)}" style="display:inline-block;margin-top:20px;background:#470A7F;color:#ffffff;text-decoration:none;font-weight:800;font-size:15px;padding:14px 22px;border-radius:14px">${esc(a.boton.texto)}</a>`
    : '';
  return `<!doctype html><html lang="es"><body style="margin:0;background:#F8F6FB;font-family:Manrope,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F8F6FB;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:24px;padding:28px">
<tr><td><img src="${LOGO}" alt="Pasamanos" height="32" style="display:block;height:32px"></td></tr>
<tr><td style="padding-top:18px"><span style="display:inline-block;background:#D9FF00;color:#470A7F;font-size:11px;font-weight:800;padding:4px 10px;border-radius:999px">AVISO PARA ADMINISTRACIÓN</span></td></tr>
<tr><td style="padding-top:12px;color:#470A7F;font-size:22px;font-weight:800;line-height:1.25">${esc(a.titulo)}</td></tr>
<tr><td style="padding-top:12px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${filas}</table>${boton}</td></tr>
<tr><td style="padding-top:24px;color:#9a9a9a;font-size:11px">Te llega porque sos administrador de Pasamanos.</td></tr>
</table></td></tr></table></body></html>`;
}

export async function avisarAdmins(a: Aviso): Promise<void> {
  const clave = process.env.RESEND_API_KEY;
  const para = (process.env.AVISOS_ADMIN_EMAILS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (!clave || !para.length) {
    console.info(`[avisos] sin RESEND_API_KEY o AVISOS_ADMIN_EMAILS; no se envía: ${a.asunto}`);
    return;
  }
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${clave}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: process.env.EMAIL_REMITENTE || 'Pasamanos <avisos@pasamanos.com.py>',
        to: para,
        subject: `[Pasamanos] ${a.asunto}`,
        html: htmlAviso(a),
      }),
      signal: AbortSignal.timeout(5000),
    });
    if (!r.ok) console.error('[avisos] Resend respondió', r.status, await r.text());
  } catch (e) {
    console.error('[avisos] no se pudo enviar', e instanceof Error ? e.message : e);
  }
}
