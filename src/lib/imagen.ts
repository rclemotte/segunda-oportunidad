'use client';

/** Tope de peso por foto: si al comprimir queda más pesada, se vuelve a comprimir más chica. */
const PESO_MAX = 900 * 1024;

type Fuente = { dibujo: CanvasImageSource; ancho: number; alto: number; liberar: () => void };

/** Abre la foto con createImageBitmap y, si falla (memoria en celulares, formatos raros), con <img>. */
async function abrir(archivo: File): Promise<Fuente | null> {
  try {
    const b = await createImageBitmap(archivo);
    return { dibujo: b, ancho: b.width, alto: b.height, liberar: () => b.close() };
  } catch {
    /* probamos con <img> */
  }
  const url = URL.createObjectURL(archivo);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    if (!img.naturalWidth) throw new Error('sin tamaño');
    return { dibujo: img, ancho: img.naturalWidth, alto: img.naturalHeight, liberar: () => URL.revokeObjectURL(url) };
  } catch {
    URL.revokeObjectURL(url);
    return null;
  }
}

function codificar(f: Fuente, ladoMax: number, calidad: number): Promise<Blob | null> {
  const escala = Math.min(1, ladoMax / Math.max(f.ancho, f.alto));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(f.ancho * escala));
  canvas.height = Math.max(1, Math.round(f.alto * escala));
  const ctx = canvas.getContext('2d');
  if (!ctx) return Promise.resolve(null);
  ctx.fillStyle = '#fff'; // PNG con transparencia: fondo blanco en vez de negro
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(f.dibujo, 0, 0, canvas.width, canvas.height);
  return new Promise((res) => canvas.toBlob(res, 'image/jpeg', calidad));
}

/** Achica y comprime una foto en el navegador antes de subirla (ahorra datos móviles y espacio). */
export async function comprimirImagen(archivo: File, ladoMax = 1600, calidad = 0.82): Promise<Blob> {
  if (!archivo.type.startsWith('image/') && !/\.(heic|heif)$/i.test(archivo.name)) return archivo;
  const fuente = await abrir(archivo);
  if (!fuente) return archivo; // el navegador no puede abrirla (ej. HEIC en algunos Android)
  try {
    let lado = ladoMax;
    let q = calidad;
    let blob = await codificar(fuente, lado, q);
    // Si igual queda pesada (fotos con mucho detalle), bajamos calidad y tamaño de a poco
    for (let i = 0; blob && blob.size > PESO_MAX && i < 3; i++) {
      q = Math.max(0.6, q - 0.1);
      lado = Math.round(lado * 0.85);
      blob = await codificar(fuente, lado, q);
    }
    return blob ?? archivo;
  } catch {
    return archivo;
  } finally {
    fuente.liberar();
  }
}

export function idAleatorio() {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2) + Date.now().toString(36);
}
