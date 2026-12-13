'use client';

import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';

type Detector = { detect: (v: HTMLVideoElement) => Promise<{ rawValue: string }[]> };

/** ¿El navegador lee QR con la cámara? (Chrome en Android sí; en iPhone se tipea el código). */
export function puedeEscanear() {
  return typeof window !== 'undefined' && 'BarcodeDetector' in window && !!navigator.mediaDevices?.getUserMedia;
}

/** Cámara a pantalla completa que lee el QR de la etiqueta y devuelve el texto. */
export function Escaner({ onLeer, onCerrar }: { onLeer: (texto: string) => void; onCerrar: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let vivo = true;
    let stream: MediaStream | null = null;
    const Clase = (window as unknown as { BarcodeDetector: new (o: { formats: string[] }) => Detector }).BarcodeDetector;
    const detector = new Clase({ formats: ['qr_code', 'code_128'] });
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: 'environment' } })
      .then(async (s) => {
        stream = s;
        if (!video.current) return;
        video.current.srcObject = s;
        await video.current.play();
        while (vivo && video.current) {
          try {
            const r = await detector.detect(video.current);
            if (r[0]?.rawValue) {
              onLeer(r[0].rawValue);
              return;
            }
          } catch {
            // cuadro sin código: seguimos
          }
          await new Promise((ok) => setTimeout(ok, 250));
        }
      })
      .catch(() => setError('No pudimos abrir la cámara. Tipeá el código de la etiqueta.'));
    return () => {
      vivo = false;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [onLeer]);

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black">
      <button onClick={onCerrar} className="absolute right-4 top-4 z-10 rounded-full bg-white/20 p-2 text-white" aria-label="Cerrar"><X className="h-6 w-6" /></button>
      <video ref={video} playsInline muted className="h-full w-full object-cover" />
      <div className="pointer-events-none absolute inset-0 grid place-items-center">
        <div className="h-60 w-60 rounded-3xl border-4 border-lila" />
      </div>
      <p className="absolute bottom-10 w-full text-center text-sm font-bold text-white">{error || 'Apuntá al QR de la etiqueta'}</p>
    </div>
  );
}
