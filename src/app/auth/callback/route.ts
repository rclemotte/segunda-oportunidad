import { NextResponse, type NextRequest } from 'next/server';
import type { EmailOtpType } from '@supabase/supabase-js';
import { crearClienteServidor } from '@/lib/supabase/server';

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
      const plan = data.user?.user_metadata?.plan_elegido;
      const esRegistro = type === 'email' || type === 'signup';
      if (esRegistro && next === '/' && typeof plan === 'string') {
        return NextResponse.redirect(`${origin}/vender?plan=${encodeURIComponent(plan)}`);
      }
      return NextResponse.redirect(`${origin}${next}`);
    }
  } else if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(`${origin}${next}`);
  }
  return NextResponse.redirect(`${origin}${esRecuperacion ? '/recuperar-contrasena' : '/ingresar'}?error=link`);
}
