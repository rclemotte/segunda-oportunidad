'use client';

/**
 * Revisión automática de fotos en el navegador, antes de subirlas.
 *
 * 1. Desnudos / contenido sexual: modelo NSFWJS (MobileNetV2), servido desde
 *    /public/modelos/nsfw, sin depender de servicios externos. Si es claro, la foto no se sube; si es dudoso, la publicación queda
 *    "en revisión" hasta que la apruebe el admin.
 * 2. ¿Es ropa, calzado o accesorio?: MobileNet (clases de ImageNet). Si ninguna clase de
 *    prenda aparece entre las más probables, se le pregunta al vendedor; si confirma, la
 *    publicación queda en revisión.
 *
 * Si un modelo no carga (celular viejo, sin conexión a tfhub.dev), no se bloquea nada:
 * la foto pasa y el admin la puede retirar desde Admin → Prendas.
 */

export type ResultadoFoto = {
  /** No se puede publicar (desnudo o contenido sexual explícito) */
  bloquear: boolean;
  /** Dudosa: queda en revisión del admin */
  revisar: boolean;
  /** No parece ropa, calzado ni accesorio */
  noPrenda: boolean;
  motivo: string;
};

// Umbrales (probabilidad de Porn + Hentai de NSFWJS)
const UMBRAL_BLOQUEO = 0.6;
const UMBRAL_REVISION = 0.3;
// Suma mínima de probabilidad de clases de prendas entre las 10 más probables de MobileNet
const UMBRAL_PRENDA = 0.05;

/** Índices de ImageNet que son ropa, calzado, accesorios, perfumes (perfume, loción), relojes (agujas, cronómetro, digital) o fotos típicas de ropa (placard, pila de ropa) */
const CLASES_PRENDA = new Set([
  399, 400, 409, 411, 414, 433, 443, 445, 451, 452, 457, 459, 464, 465, 474, 488, 496, 501, 502, 514, 515, 518, 529, 531, 533,
  552, 568, 578, 591, 601, 608, 610, 614, 617, 630, 631, 636, 638, 639, 652, 655, 658, 667, 679, 689, 697, 711, 735, 748, 750, 770,
  774, 775, 788, 806, 808, 824, 826, 834, 836, 837, 841, 842, 869, 885, 887, 892, 893, 894, 906, 911,
]);

type Clasificador = { classify: (img: HTMLImageElement, top?: number) => Promise<{ className: string; probability: number }[]> };
type ModeloNsfw = { classify: (img: HTMLImageElement) => Promise<{ className: string; probability: number }[]> };
type ModeloMobilenet = Clasificador;

let nsfw: Promise<ModeloNsfw | null> | null = null;
let mobilenet: Promise<ModeloMobilenet | null> | null = null;
let nombresPrenda: Set<string> | null = null;

function cargarNsfw() {
  nsfw ??= (async () => {
    try {
      await import('@tensorflow/tfjs');
      // Modelo MobileNetV2 de NSFWJS, servido desde /public/modelos/nsfw (sin depender de terceros)
      const { NSFWJS } = await import('nsfwjs/core');
      const m = new NSFWJS('/modelos/nsfw/model.json', { size: 224 });
      await m.load();
      return m as unknown as ModeloNsfw;
    } catch (e) {
      console.warn('moderación: no cargó NSFWJS', e);
      return null;
    }
  })();
  return nsfw;
}

function cargarMobilenet() {
  mobilenet ??= (async () => {
    try {
      await import('@tensorflow/tfjs');
      const m = await import('@tensorflow-models/mobilenet');
      const { IMAGENET_CLASSES } = await import('@tensorflow-models/mobilenet/dist/imagenet_classes');
      nombresPrenda = new Set(Array.from(CLASES_PRENDA, (i) => (IMAGENET_CLASSES as Record<number, string>)[i]));
      return (await m.load({ version: 2, alpha: 0.5 })) as unknown as ModeloMobilenet;
    } catch (e) {
      console.warn('moderación: no cargó MobileNet', e);
      return null;
    }
  })();
  return mobilenet;
}

/** Empieza a bajar los modelos apenas se abre el formulario, así la primera foto no espera tanto */
export function precargarModeracion() {
  void cargarNsfw();
  void cargarMobilenet();
}

async function aImagen(blob: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

export async function revisarFoto(blob: Blob): Promise<ResultadoFoto> {
  const ok: ResultadoFoto = { bloquear: false, revisar: false, noPrenda: false, motivo: '' };
  let img: HTMLImageElement;
  try {
    img = await aImagen(blob);
  } catch {
    return ok;
  }

  const [mNsfw, mNet] = await Promise.all([cargarNsfw(), cargarMobilenet()]);

  if (mNsfw) {
    try {
      const pred = await mNsfw.classify(img);
      const p = (n: string) => pred.find((x) => x.className === n)?.probability ?? 0;
      const explicito = p('Porn') + p('Hentai');
      if (explicito >= UMBRAL_BLOQUEO) {
        return { bloquear: true, revisar: true, noPrenda: false, motivo: 'La foto parece tener desnudos o contenido sexual.' };
      }
      if (explicito >= UMBRAL_REVISION) {
        ok.revisar = true;
        ok.motivo = 'Foto con posible contenido inapropiado';
      }
    } catch (e) {
      console.warn('moderación: NSFWJS falló', e);
    }
  }

  if (mNet) {
    try {
      const top = await mNet.classify(img, 10);
      const prenda = top.filter((x) => nombresPrenda?.has(x.className)).reduce((s, x) => s + x.probability, 0);
      if (prenda < UMBRAL_PRENDA) {
        ok.noPrenda = true;
        ok.motivo ||= 'La foto no parece ropa, calzado, accesorio, perfume ni reloj';
      }
    } catch (e) {
      console.warn('moderación: MobileNet falló', e);
    }
  }
  return ok;
}
