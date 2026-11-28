'use server';

import { redirect } from 'next/navigation';
import { crearClienteServidor } from '@/lib/supabase/server';

// Paso 2: con la sesión que abrió el link del email, fija la nueva contraseña
export async function actualizarContrasena(_: unknown, fd: FormData) {
  const password = String(fd.get('password') ?? '');
  const repetir = String(fd.get('repetir') ?? '');
  if (password.length < 8) return { error: 'La contraseña debe tener al menos 8 caracteres.' };
  if (password !== repetir) return { error: 'Las contraseñas no coinciden.' };

  const supabase = crearClienteServidor();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: 'El link venció. Pedí uno nuevo desde "¿Olvidaste tu contraseña?".' };

  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    return {
      error: /different from the old/i.test(error.message)
        ? 'La nueva contraseña tiene que ser distinta a la anterior.'
        : 'No pudimos cambiar la contraseña. Probá de nuevo.',
    };
  }
  redirect('/cuenta?contrasena=ok');
}
