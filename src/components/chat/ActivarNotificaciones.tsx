'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Bell, BellOff, Loader2 } from 'lucide-react';
import { crearClienteNavegador } from '@/lib/supabase/client';

const CLAVE = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

function base64ABytes(b64: string) {
  const relleno = '='.repeat((4 - (b64.length % 4)) % 4);
  const crudo = atob((b64 + relleno).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(crudo, (c) => c.charCodeAt(0));
}

type Estado = 'cargando' | 'no_soportado' | 'iphone_instalar' | 'bloqueado' | 'apagado' | 'activo';

/**
 * Botón para recibir los mensajes del chat como notificación del celular (0088).
 * En iPhone solo funciona con la app instalada en la pantalla de inicio: ahí lleva a /instalar.
 */
export function ActivarNotificaciones({ compacto = false }: { compacto?: boolean }) {
  const [estado, setEstado] = useState<Estado>('cargando');
  const [trabajando, setTrabajando] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    (async () => {
      const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
      const instalada = window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
      if (!CLAVE || !('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
        return setEstado(ios && !instalada ? 'iphone_instalar' : 'no_soportado');
      }
      if (Notification.permission === 'denied') return setEstado('bloqueado');
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager.getSubscription();
      setEstado(sub && Notification.permission === 'granted' ? 'activo' : 'apagado');
    })().catch(() => setEstado('no_soportado'));
  }, []);

  async function activar() {
    setTrabajando(true);
    setError('');
    try {
      const permiso = await Notification.requestPermission();
      if (permiso !== 'granted') {
        setEstado(permiso === 'denied' ? 'bloqueado' : 'apagado');
        return;
      }
      const reg = (await navigator.serviceWorker.getRegistration()) ?? (await navigator.serviceWorker.register('/sw.js'));
      await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64ABytes(CLAVE!) }));
      const j = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
      const { error: e } = await crearClienteNavegador().rpc('push_guardar', { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth, p_agente: navigator.userAgent });
      if (e) throw new Error(e.message);
      setEstado('activo');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudieron activar');
    } finally {
      setTrabajando(false);
    }
  }

  async function desactivar() {
    setTrabajando(true);
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = await reg?.pushManager.getSubscription();
    if (sub) {
      await crearClienteNavegador().rpc('push_quitar', { p_endpoint: sub.endpoint });
      await sub.unsubscribe();
    }
    setEstado('apagado');
    setTrabajando(false);
  }

  if (estado === 'cargando' || estado === 'no_soportado') return null;
  if (estado === 'activo')
    return compacto ? null : (
      <p className="mb-3 flex items-center gap-2 text-[13px] text-carbon-500">
        <Bell className="h-4 w-4 text-violeta" /> Las notificaciones de mensajes están activadas en este dispositivo.
        <button type="button" onClick={desactivar} disabled={trabajando} className="font-semibold underline">Desactivar</button>
      </p>
    );

  return (
    <div className="mb-3 flex items-start gap-3 rounded-2xl bg-lavanda px-4 py-3 text-[13px] text-violeta">
      {estado === 'bloqueado' ? <BellOff className="mt-0.5 h-5 w-5 shrink-0" /> : <Bell className="mt-0.5 h-5 w-5 shrink-0" />}
      <div className="flex-1">
        {estado === 'iphone_instalar' ? (
          <p>
            <b>¿Querés enterarte al instante cuando te escriben?</b> En iPhone, primero instalá Pasamanos en tu pantalla de inicio.{' '}
            <Link href="/instalar" className="font-bold underline">Ver cómo</Link>
          </p>
        ) : estado === 'bloqueado' ? (
          <p>Bloqueaste las notificaciones de Pasamanos. Para recibir los mensajes al instante, habilitalas en la configuración del navegador.</p>
        ) : (
          <>
            <p><b>Enterate al instante cuando te escriben.</b> Te avisamos en el celular cada mensaje nuevo.</p>
            <button type="button" onClick={activar} disabled={trabajando} className="btn-primario mt-2 h-9 px-4 text-[13px]">
              {trabajando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Bell className="h-4 w-4" />} Activar notificaciones
            </button>
          </>
        )}
        {error && <p className="mt-1 text-error">{error}</p>}
      </div>
    </div>
  );
}
