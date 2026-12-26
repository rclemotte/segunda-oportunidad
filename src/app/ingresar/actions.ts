'use server';

import { redirect } from 'next/navigation';
import { limpiarFechaNacimiento } from '@/lib/edad';
import { limpiarGenero } from '@/lib/genero';
import { limpiarCedula } from '@/lib/cedula';
import { errorIngreso, errorRegistro } from '@/lib/erroresAcceso';
import { headers } from 'next/headers';
import { crearClienteServidor } from '@/lib/supabase/server';
import { hashContrato, registrarAceptacion } from '@/lib/contrato';
import { CONTRATO_VERSION } from '@/legal/contrato';
import { CODIGOS_PLAN, DEPARTAMENTOS, limpiarPreferencias } from '@/lib/catalogo';

function destinoSeguro(next: FormDataEntryValue | null) {
  const s = typeof next === 'string' ? next : '/';
  return s.startsWith('/') && !s.startsWith('//') ? s : '/';
}

export async function ingresar(_: unknown, fd: FormData) {
  const supabase = crearClienteServidor();
  const email = String(fd.get('email') ?? '').trim();
  const { error } = await supabase.auth.signInWithPassword({
    email,
    password: String(fd.get('password') ?? ''),
  });
  if (error) {
    if (error.code !== 'invalid_credentials') console.error('ingresar', error.status, error.code, error.message);
    return { error: errorIngreso(error), sinConfirmar: error.code === 'email_not_confirmed' ? email : undefined };
  }
  redirect(destinoSeguro(fd.get('next')));
}

export async function registrarse(_: unknown, fd: FormData) {
  const supabase = crearClienteServidor();
  const nombre = String(fd.get('nombre') ?? '').trim();
  const email = String(fd.get('email') ?? '').trim();
  const password = String(fd.get('password') ?? '');
  if (!nombre) return { error: 'Escribí tu nombre.' };
  // Cédula (0097): el perfil la toma de user_metadata y queda fija
  const ciNumero = limpiarCedula(fd.get('ci_numero'));
  if (!ciNumero) return { error: 'Escribí tu número de cédula (solo números, de 5 a 9 cifras).' };
  if (fd.get('ci_confirmo') !== 'on') return { error: 'Confirmá que ese es tu número de cédula.' };
  if (password.length < 8) return { error: 'La contraseña debe tener al menos 8 caracteres.' };
  if (fd.get('acepto') !== 'on') return { error: 'Para crear tu cuenta tenés que aceptar el contrato de adhesión.' };
  // Ubicación (paso 1) y talles e intereses (paso 3, opcional). El perfil los toma de user_metadata (0025).
  const departamento = String(fd.get('departamento') ?? '');
  const ciudad = String(fd.get('ciudad') ?? '').trim().slice(0, 60);
  if (!DEPARTAMENTOS.includes(departamento) || !ciudad) return { error: 'Elegí tu departamento y escribí tu ciudad.' };
  // Fecha de nacimiento opcional (0090): el perfil la toma de user_metadata
  const fechaNacimiento = limpiarFechaNacimiento(fd.get('fecha_nacimiento'));
  if (fechaNacimiento === 'invalida') return { error: 'Revisá tu fecha de nacimiento (o dejala vacía).' };
  let preferencias = limpiarPreferencias(null);
  try {
    preferencias = limpiarPreferencias(JSON.parse(String(fd.get('preferencias') ?? '{}')));
  } catch {
    /* sin preferencias */
  }

  // Paso 2 del registro: 'comprador' o el código del plan con el que quiere vender
  const perfil = String(fd.get('perfil') ?? 'comprador');
  const plan = (CODIGOS_PLAN as readonly string[]).includes(perfil) ? perfil : null;

  const origen = process.env.NEXT_PUBLIC_SITE_URL || headers().get('origin') || '';
  // Vendedor: después de crear la cuenta va a completar sus datos de vendedor con el plan elegido.
  // Si eligió las dos cosas y estaba por pagar, primero termina la compra (vender le queda en Mi perfil).
  const volver = destinoSeguro(fd.get('next'));
  const comprando = fd.get('uso') === 'ambos' && volver.startsWith('/checkout');
  const next = plan && !comprando ? `/vender?plan=${plan}` : volver;
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      // plan_elegido queda en la cuenta por si confirma el email en otro dispositivo o entra por /ingresar
      data: {
        nombre,
        ci_numero: ciNumero,
        departamento,
        ciudad,
        ...(fechaNacimiento ? { fecha_nacimiento: fechaNacimiento } : {}),
        ...(limpiarGenero(fd.get('genero')) ? { genero: limpiarGenero(fd.get('genero')) } : {}),
        ...preferencias,
        // Pasamanos Club y avisos por WhatsApp (0036): el perfil los toma de acá
        club: fd.get('club') === 'on',
        acepta_whatsapp: fd.get('acepta_whatsapp') === 'on',
        // Aceptó este contrato al registrarse: si falta activar el email, se registra cuando toca el link
        contrato_registro: { version: CONTRATO_VERSION, hash: hashContrato(), en: new Date().toISOString() },
        // El link del email no trae a dónde volver: queda en la cuenta
        ...(volver !== '/' ? { volver: volver.slice(0, 300) } : {}),
        ...(plan ? { plan_elegido: plan, uso: fd.get('uso') === 'ambos' ? 'ambos' : 'vender' } : { uso: 'comprar' }),
      },
      emailRedirectTo: `${origen}/auth/callback?next=${encodeURIComponent(next)}`,
    },
  });
  if (error) {
    console.error('registrarse', error.status, error.code, error.message);
    return errorRegistro(error);
  }
  // Con la confirmación por email activada, Supabase no da error si el email ya tiene cuenta: responde sin
  // identidades y no manda nada. Sin este aviso la persona se queda esperando un email que no llega.
  if (!data.session && data.user && !data.user.identities?.length) {
    return errorRegistro({ message: 'already registered', status: 422, code: 'user_already_exists' });
  }
  if (!data.session) {
    // Sin sesión todavía (falta confirmar el email): la aceptación se registra al tocar el link (auth/callback)
    return {
      sinConfirmar: email,
      ok: plan
        ? `Te mandamos un email a ${email}. Tocá el link para activar tu cuenta y seguimos con tus datos de vendedor.`
        : `Te mandamos un email a ${email}. Tocá el link para activar tu cuenta.`,
    };
  }
  // Con sesión: queda registrada la aceptación del contrato (fecha, IP, sesión, versión)
  const r = await registrarAceptacion(supabase);
  if (r.error) console.error('aceptar_contrato al registrarse', r.error);
  redirect(next);
}

/** Vuelve a mandar el email para activar la cuenta. No dice si el email tiene cuenta o no. */
export async function reenviarConfirmacion(email: string): Promise<{ error?: string }> {
  const { error } = await crearClienteServidor().auth.resend({ type: 'signup', email: email.trim() });
  if (!error) return {};
  console.error('reenviarConfirmacion', error.status, error.code, error.message);
  return { error: error.status === 429 ? 'Recién te mandamos uno. Esperá un minuto y volvé a probar.' : 'No pudimos mandar el email. Volvé a probar en un momento.' };
}

export async function salir() {
  const supabase = crearClienteServidor();
  await supabase.auth.signOut();
  redirect('/');
}
