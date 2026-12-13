// Condiciones de Pasamanos Ads (0063). BORRADOR para revisar con Ángel y el abogado.
// Para publicar una versión nueva: copiar el .md con el número nuevo y cambiar la versión acá.
// Cada campaña guarda la versión que el anunciante aceptó al enviarla.
import texto from './ads-v1.0.md';

export const ADS_CONDICIONES = {
  version: '1.0',
  titulo: 'Condiciones de Pasamanos Ads',
  texto: texto as string,
} as const;
