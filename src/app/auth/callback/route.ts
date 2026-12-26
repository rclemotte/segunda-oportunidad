import { NextResponse, type NextRequest } from 'next/server';
import type { EmailOtpType } from '@supabase/supabase-js';
import { crearClienteServidor } from '@/lib/supabase/server';
import { contratoAceptado, hashContrato, registrarAceptacion } from '@/lib/contrato';
import { CONTRATO_VERSION } from '@/legal/contrato';

// Links de los emails (confirmar cuenta, recuperar contraseña): canjea el código por una sesión.
// Acepta ?code= (flujo PKCE por defecto) y ?token_hash=&type= (plantilla de email con {{ .TokenHash }},
// que funciona aunque el link se abra en otro navegador o dispositivo).
export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');
  const tokenHash = searchParams.get('token_hash');
  const type = searchParams.get('type') as EmailOtpType | null;
  const nextParam = searchParams.get('next') ?? '/';
  const next = nextParam.startsWith('/') && !nextParam.startsWith('//') ? nextParam : '/';
  const esRecuperacion = type === 'recovery' || next.startsWith('/auth/actualizar-contrasena');

  const supabase = crearClienteServidor();
  if (tokenHash && type) {
    const { data, error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    if (!error) {
      if (esRecuperacion) return NextResponse.redirect(`${origin}/auth/actualizar-contrasena`);
      // El email de "Activá tu cuenta" no trae ?next=: si se registró para vender, sigue con sus datos de vendedor
      const { plan_elegido: plan, uso, volver: destinoCompra } = data.user?.user_metadata ?? {};
      const esRegistro = type === 'email' || type === 'signup';
      // Ya aceptó el contrato en el formulario de registro: no se le pide otra vez, salvo que el texto haya cambiado
      const firmado = data.user?.user_metadata?.contrato_registro;
      if (esRegistro && firmado?.version === CONTRATO_VERSION && firmado?.hash === hashContrato() && !(await contratoAceptado(supabase))) {
        const r = await registrarAceptacion(supabase);
        if (r.error) console.error('aceptar_contrato al activar la cuenta', r.error);
      }
      const comprando = uso === 'ambos' && typeof destinoCompra === 'string' && destinoCompra.startsWith('/checkout');
      if (esRegistro && next === '/' && typeof plan === 'string' && !comprando) {
        return NextResponse.redirect(`${origin}/vender?plan=${encodeURIComponent(plan)}`);
      }
      // Comprador que se registró en medio de una compra: vuelve a donde estaba
      const volver = data.user?.user_metadata?.volver;
      const destino = esRegistro && next === '/' && typeof volver === 'string' && volver.startsWith('/') && !volver.startsWith('//') ? volver : next;
      return NextResponse.redirect(`${origin}${destino}`);
    }
  } else if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(`${origin}${next}`);
  }
  return NextResponse.redirect(`${origin}${esRecuperacion ? '/recuperar-contrasena' : '/ingresar'}?error=link`);
}
