'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Download, EllipsisVertical, Share, SquarePlus, X } from 'lucide-react';

/** Evento de Chrome/Android para instalar la PWA (no está en los tipos de TS). */
type EventoInstalar = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> };

export type Plataforma = 'ios' | 'android' | 'otro';

const CLAVE = 'pm-instalar-oculto-hasta';
const DIAS_AHORA_NO = 7;
// Rutas de trabajo donde el aviso molesta, y registro e ingreso: tapaba el formulario mientras lo completaban
const RUTAS_SIN_AVISO = ['/admin', '/logistica', '/transportadora', '/vender/caja', '/checkout', '/auth', '/registro', '/ingresar', '/recuperar-contrasena'];

let eventoGuardado: EventoInstalar | null = null;

export function detectarPlataforma(): Plataforma {
  if (typeof navigator === 'undefined') return 'otro';
  const ua = navigator.userAgent;
  // iPadOS se presenta como Mac con pantalla táctil
  if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  return 'otro';
}

export function yaInstalada() {
  if (typeof window === 'undefined') return false;
  return window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

/** Guarda el evento de instalación de Android para usarlo cuando la persona toque "Instalar". */
export function useEventoInstalar() {
  const [evento, setEvento] = useState<EventoInstalar | null>(eventoGuardado);
  useEffect(() => {
    const guardar = (e: Event) => {
      e.preventDefault();
      eventoGuardado = e as EventoInstalar;
      setEvento(eventoGuardado);
    };
    const instalada = () => {
      eventoGuardado = null;
      setEvento(null);
    };
    window.addEventListener('beforeinstallprompt', guardar);
    window.addEventListener('appinstalled', instalada);
    return () => {
      window.removeEventListener('beforeinstallprompt', guardar);
      window.removeEventListener('appinstalled', instalada);
    };
  }, []);
  const instalar = async () => {
    if (!evento) return false;
    await evento.prompt();
    const { outcome } = await evento.userChoice;
    eventoGuardado = null;
    setEvento(null);
    return outcome === 'accepted';
  };
  return { puedeInstalar: !!evento, instalar };
}

/** Pasos para agregar Pasamanos a la pantalla de inicio, según el celular. */
export function PasosInstalar({ plataforma }: { plataforma: Plataforma }) {
  const pasos =
    plataforma === 'ios'
      ? [
          { icono: <Share className="h-5 w-5" />, texto: <>Abrí <b>pasamanos.com.py</b> en <b>Safari</b> y tocá <b>Compartir</b> (el cuadrado con la flecha, abajo).</> },
          { icono: <SquarePlus className="h-5 w-5" />, texto: <>Bajá y tocá <b>Agregar a inicio</b>.</> },
          { icono: <Download className="h-5 w-5" />, texto: <>Tocá <b>Agregar</b>. Listo: Pasamanos queda en tu pantalla como una app.</> },
        ]
      : [
          { icono: <EllipsisVertical className="h-5 w-5" />, texto: <>Abrí <b>pasamanos.com.py</b> en <b>Chrome</b> y tocá el menú <b>⋮</b> (arriba a la derecha).</> },
          { icono: <SquarePlus className="h-5 w-5" />, texto: <>Tocá <b>Instalar app</b> o <b>Agregar a la pantalla principal</b>.</> },
          { icono: <Download className="h-5 w-5" />, texto: <>Confirmá con <b>Instalar</b>. Listo: Pasamanos queda en tu pantalla como una app.</> },
        ];
  return (
    <ol className="space-y-3">
      {pasos.map((p, i) => (
        <li key={i} className="flex items-start gap-3 text-[14px]">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-lavanda font-extrabold text-violeta-600">{i + 1}</span>
          <span className="flex-1 pt-1">{p.texto}</span>
          <span className="pt-1 text-violeta-600">{p.icono}</span>
        </li>
      ))}
    </ol>
  );
}

/**
 * Aviso que aparece al abrir la web desde el celular (pedido de Ángel):
 * en Android ofrece el botón Instalar; en iPhone muestra los pasos de Safari.
 * No aparece si ya está instalada, en computadora, ni en pantallas de trabajo (admin, caja, checkout).
 */
export function AvisoInstalarApp() {
  const ruta = usePathname();
  const [visible, setVisible] = useState(false);
  const [plataforma, setPlataforma] = useState<Plataforma>('otro');
  const { puedeInstalar, instalar } = useEventoInstalar();

  useEffect(() => {
    const p = detectarPlataforma();
    setPlataforma(p);
    if (p === 'otro' || yaInstalada()) return;
    let hasta = 0;
    try {
      hasta = Number(localStorage.getItem(CLAVE)) || 0;
    } catch {
      /* modo privado */
    }
    if (Date.now() < hasta) return;
    const t = setTimeout(() => setVisible(true), 2500);
    return () => clearTimeout(t);
  }, []);

  const ocultar = (dias: number) => {
    setVisible(false);
    try {
      localStorage.setItem(CLAVE, String(Date.now() + dias * 86_400_000));
    } catch {
      /* modo privado */
    }
  };

  if (!visible || RUTAS_SIN_AVISO.some((r) => ruta?.startsWith(r))) return null;

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-carbon/40 md:hidden" role="dialog" aria-modal="true" aria-labelledby="instalar-titulo" onClick={() => ocultar(DIAS_AHORA_NO)}>
      <div className="w-full rounded-t-[28px] bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-tarjeta" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icons/icon-192.png" alt="" className="h-14 w-14 rounded-2xl" />
          <div className="flex-1">
            <h2 id="instalar-titulo" className="text-lg font-extrabold text-tinta">Instalá Pasamanos en tu celular</h2>
            <p className="text-[13px] text-carbon-500">Entrás de un toque, como una app. Gratis y sin ocupar casi espacio.</p>
          </div>
          <button aria-label="Cerrar" className="rounded-full p-1 text-carbon-500" onClick={() => ocultar(DIAS_AHORA_NO)}>
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4">
          {plataforma === 'android' && puedeInstalar ? (
            <button
              className="btn-primario w-full"
              onClick={async () => {
                const ok = await instalar();
                ocultar(ok ? 3650 : DIAS_AHORA_NO);
              }}
            >
              <Download className="h-5 w-5" /> Instalar la app
            </button>
          ) : (
            <PasosInstalar plataforma={plataforma} />
          )}
        </div>

        <div className="mt-4 flex items-center justify-between text-[13px]">
          <button className="font-semibold text-carbon-500" onClick={() => ocultar(3650)}>
            No mostrar más
          </button>
          <Link href="/instalar" className="font-bold text-violeta-600" onClick={() => ocultar(DIAS_AHORA_NO)}>
            Ver instructivo
          </Link>
          <button className="font-bold text-violeta-600" onClick={() => ocultar(DIAS_AHORA_NO)}>
            Ahora no
          </button>
        </div>
      </div>
    </div>
  );
}
