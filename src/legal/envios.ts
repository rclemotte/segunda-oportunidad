// Condiciones de Pasamanos Envíos (BORRADOR v0.1, modo prueba: falta revisión del abogado y seguro).
// Para publicar una versión nueva: copiar el .md con el número nuevo y cambiar la versión acá.
import comercio from './envios-comercio-v0.1.md';
import conductor from './envios-conductor-v0.1.md';

export const ENVIOS_CONDICIONES = {
  comercio: { version: '0.1', titulo: 'Condiciones de Pasamanos Envíos para comercios', texto: comercio as string },
  conductor: { version: '0.1', titulo: 'Condiciones de Pasamanos Envíos para conductores', texto: conductor as string },
} as const;

export type DocumentoEnvios = keyof typeof ENVIOS_CONDICIONES;
