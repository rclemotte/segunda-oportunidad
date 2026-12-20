// Contrato de adhesión de Pasamanos. Vigente: contrato-v1.2.md (v1.0 de Riccardo, 2026-12-04, + régimen de faltas, 2026-12-09, + chat interno, 2026-12-20).
// Titular: Riccardo Clemotte (datos cargados 2026-12-04; el correo se agrega más adelante).
//
// Para publicar una versión nueva: copiar el .md con el número nuevo, cambiar CONTRATO_VERSION
// y correr en Supabase:  insert into public.contratos (version) values ('1.1');
// Todos los usuarios van a tener que aceptarla de nuevo antes de operar.
import texto from './contrato-v1.2.md';

export const CONTRATO_VERSION = '1.2';
export const CONTRATO_TITULO = 'Contrato de adhesión electrónico, términos y condiciones generales de uso y contratación';
export const CONTRATO_TEXTO: string = texto;
