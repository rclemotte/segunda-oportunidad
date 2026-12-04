import { NextResponse } from 'next/server';
import { crearClienteServidor } from '@/lib/supabase/server';
import { fechaHoraPy, hashContrato, misAceptaciones } from '@/lib/contrato';
import { escapar, markdownAHtml } from '@/lib/legalHtml';
import { CONTRATO_TEXTO, CONTRATO_VERSION } from '@/legal/contrato';

export const dynamic = 'force-dynamic';

/** Descarga el contrato aceptado con el registro de aceptación (archivo HTML que abre cualquier navegador) */
export async function GET() {
  const supabase = crearClienteServidor();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(new URL('/ingresar?next=/cuenta/contrato', process.env.NEXT_PUBLIC_SITE_URL || 'https://www.pasamanos.com.py'));

  const aceptaciones = await misAceptaciones(supabase, user.id);
  const hash = hashContrato();
  const filas = aceptaciones
    .map(
      (a) => `<tr><td>${escapar(a.tipo === 'aceptacion' ? 'Aceptación' : 'Confirmación')}</td><td>${escapar(a.version)}</td><td>${escapar(fechaHoraPy(a.aceptado_en))}</td><td>${escapar(a.ip || '—')}</td><td>${escapar(a.sesion_id || '—')}</td><td class="h">${escapar(a.hash_texto)}${a.version === CONTRATO_VERSION && a.hash_texto !== hash ? ' (texto distinto al actual)' : ''}</td></tr>`,
    )
    .join('');

  const html = `<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Contrato de adhesión Pasamanos v${escapar(CONTRATO_VERSION)}</title>
<style>
body{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;max-width:820px;margin:32px auto;padding:0 20px;color:#2B2B2B;line-height:1.55}
h1,h2,h3{color:#470A7F}h3{margin-top:24px}mark{background:#fff3cd}
table{border-collapse:collapse;width:100%;font-size:13px;margin:8px 0 24px}td,th{border:1px solid #ddd;padding:6px;text-align:left;vertical-align:top}.h{font-family:monospace;word-break:break-all;font-size:11px}
.registro{background:#f6f1fd;border-radius:12px;padding:16px;margin-bottom:24px}
</style></head><body>
<div class="registro">
<h2>Registro de aceptación</h2>
<p>Cuenta: <b>${escapar(user.email ?? user.id)}</b> · ID ${escapar(user.id)}<br>
Versión vigente: <b>${escapar(CONTRATO_VERSION)}</b> · Huella SHA-256 del texto: <span class="h">${hash}</span><br>
Descargado: ${escapar(fechaHoraPy(new Date().toISOString()))}</p>
<table><tr><th>Tipo</th><th>Versión</th><th>Fecha y hora (Paraguay)</th><th>IP</th><th>Sesión</th><th>Huella del texto aceptado</th></tr>${filas || '<tr><td colspan="6">Todavía no aceptaste el contrato.</td></tr>'}</table>
</div>
${markdownAHtml(CONTRATO_TEXTO)}
</body></html>`;

  return new NextResponse(html, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Disposition': `attachment; filename="contrato-pasamanos-v${CONTRATO_VERSION}.html"`,
      'Cache-Control': 'private, no-store',
    },
  });
}
