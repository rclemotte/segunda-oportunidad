'use server';

import { headers } from 'next/headers';
import { crearClienteServidor } from '@/lib/supabase/server';

// Paso 1: el usuario pide el link para cambiar su contraseña
export async function pedirRecuperacion(_: unknown, fd: FormData) {
  const email = String(fd.get('email') ?? '').trim();
  if (!email) return { error: 'Escribí tu email.' };

  const supabase = crearClienteServidor();
  const origen = process.env.NEXT_PUBLIC_SITE_URL || headers().get('origin') || '';
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${origen}/auth/callback?next=${encodeURIComponent('/auth/actualizar-contrasena')}`,
  });
  if (error && /rate limit|seconds/i.test(error.message)) {
    return { error: 'Ya pediste un link hace poco. Esperá un minuto y volvé a intentar.' };
  }
  // No revelamos si el email existe o no
  return {
    ok: `Si hay una cuenta con ${email}, te llegará un email con un link para crear una nueva contraseña. Revisá también la carpeta de spam.`,
  };
}
