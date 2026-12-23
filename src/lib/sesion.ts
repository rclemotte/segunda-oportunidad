import { redirect } from 'next/navigation';
import { crearClienteServidor } from '@/lib/supabase/server';

export type Perfil = {
  id: string;
  nombre: string;
  email: string | null;
  telefono: string | null;
  rol: 'usuario' | 'admin' | 'logistica';
  // 0025 (pueden faltar si la migración no corrió)
  departamento?: string;
  ciudad?: string;
  generos?: string[];
  talles_ropa?: string[];
  talles_calzado?: string[];
  intereses?: string[];
  /** 0090: AAAA-MM-DD, solo la ven la persona y los admins */
  fecha_nacimiento?: string | null;
  /** 0091: 'mujer' | 'hombre' | 'otro' | 'no_decir' y de dónde salió */
  genero?: string | null;
  genero_origen?: string | null;
  /** 0097: número de cédula confirmado (solo números); la persona no lo puede cambiar, un admin sí */
  ci_numero?: string | null;
};

export async function obtenerSesion() {
  const supabase = crearClienteServidor();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { supabase, user: null, perfil: null as Perfil | null };
  const { data: perfil, error } = await supabase.from('perfiles').select('*').eq('id', user.id).maybeSingle();
  if (error) console.error('perfil', error.message);
  return { supabase, user, perfil: perfil as Perfil | null };
}

export async function requerirSesion(siguiente = '/') {
  const s = await obtenerSesion();
  if (!s.user) redirect(`/ingresar?next=${encodeURIComponent(siguiente)}`);
  return s as typeof s & { user: NonNullable<typeof s.user> };
}

export async function requerirAdmin() {
  const s = await requerirSesion('/admin');
  if (s.perfil?.rol !== 'admin') redirect('/');
  return s;
}

/** Logística o admin (el admin puede ver y operar la bandeja de Logística). */
export async function requerirLogistica() {
  const s = await requerirSesion('/logistica');
  if (s.perfil?.rol !== 'logistica' && s.perfil?.rol !== 'admin') redirect('/');
  return s;
}

/** Socio de Pasamanos (0029): solo ellos ven Admin → Finanzas. Falso si la migración no corrió. */
export async function esSocio(supabase: ReturnType<typeof crearClienteServidor>): Promise<boolean> {
  const { data, error } = await supabase.rpc('es_socio');
  if (error) return false;
  return data === true;
}

export async function requerirSocio() {
  const s = await requerirAdmin();
  if (!(await esSocio(s.supabase))) redirect('/admin');
  return s;
}

/**
 * Panel de transportadora (0039): personas de una transportadora (hoy una sola) o Logística/admin.
 * `subrol` es la función dentro de la transportadora; Logística y admin entran como 'logistica'.
 */
export async function requerirTransportadora() {
  const s = await requerirSesion('/transportadora');
  const interno = s.perfil?.rol === 'logistica' || s.perfil?.rol === 'admin';
  const { data } = await s.supabase
    .from('transportadora_usuarios')
    .select('transportadora_id, subrol, activo, transportadoras(nombre)')
    .eq('perfil_id', s.user.id)
    .eq('activo', true)
    .maybeSingle();
  const fila = data as { transportadora_id: string; subrol: string; transportadoras: { nombre: string } | null } | null;
  if (!fila && !interno) redirect('/');
  return {
    ...s,
    transportadora: fila?.transportadora_id ?? 'multienvios',
    nombreTransportadora: fila?.transportadoras?.nombre ?? 'Transportadora',
    subrol: fila && !interno ? fila.subrol : 'logistica',
    interno,
  };
}
