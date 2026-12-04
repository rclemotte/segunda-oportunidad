// Contrato de adhesión de Pasamanos. El texto vive en contrato-v1.0.md (texto de Riccardo, 2026-12-04).
// Los datos entre corchetes ([Completar], [Razón social o titular legal]) se dejan a la vista
// hasta que Riccardo los complete.
//
// Para publicar una versión nueva: copiar el .md con el número nuevo, cambiar CONTRATO_VERSION
// y correr en Supabase:  insert into public.contratos (version) values ('1.1');
// Todos los usuarios van a tener que aceptarla de nuevo antes de operar.
import texto from './contrato-v1.0.md';

export const CONTRATO_VERSION = '1.0';
export const CONTRATO_TITULO = 'Contrato de adhesión electrónico, términos y condiciones generales de uso y contratación';
export const CONTRATO_TEXTO: string = texto;
