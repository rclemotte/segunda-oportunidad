import { limpiarCedula } from './cedula';
import { limpiarFechaNacimiento } from './edad';

/** Nombre del campo → qué tiene que corregir la persona */
export type ErroresAcceso = Record<string, string>;

/** Revisa los datos de ingreso o del paso 1 del registro antes de mandarlos. El servidor los vuelve a revisar. */
export function validarAcceso(fd: FormData, modo: 'ingresar' | 'registro'): ErroresAcceso {
  const e: ErroresAcceso = {};
  const v = (k: string) => String(fd.get(k) ?? '').trim();

  if (!v('email')) e.email = 'Escribí tu email.';
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v('email'))) e.email = 'Revisá tu email. Tiene que ser como nombre@gmail.com.';
  const clave = String(fd.get('password') ?? '');
  if (!clave) e.password = 'Escribí tu contraseña.';
  if (modo === 'ingresar') return e;

  if (!v('nombre')) e.nombre = 'Escribí tu nombre y apellido.';
  if (!limpiarCedula(v('ci_numero')) || /[^\d.\s]/.test(v('ci_numero'))) e.ci_numero = 'Escribí tu cédula solo con números, por ejemplo 4567890.';
  if (fd.get('ci_confirmo') !== 'on') e.ci_confirmo = 'Marcá esta casilla para confirmar tu cédula.';
  if (!v('departamento')) e.departamento = 'Elegí tu departamento.';
  if (!v('ciudad')) e.ciudad = 'Escribí tu ciudad.';
  if (limpiarFechaNacimiento(fd.get('fecha_nacimiento')) === 'invalida') e.fecha_nacimiento = 'Revisá la fecha, o dejala vacía.';
  if (clave && clave.length < 8) e.password = 'La contraseña tiene que tener 8 caracteres o más.';
  if (fd.get('acepto') !== 'on') e.acepto = 'Marcá esta casilla para aceptar el contrato.';
  return e;
}
