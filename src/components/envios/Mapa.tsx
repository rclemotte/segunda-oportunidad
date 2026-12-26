'use client';

import { useEffect, useRef } from 'react';
import 'leaflet/dist/leaflet.css';
import type { Map as LMapa, Marker } from 'leaflet';

/** Centro de Paraguay (para cuando no hay punto todavía). */
export const CENTRO_PY = { lat: -23.4, lng: -58.2 };
const ASUNCION = { lat: -25.2865, lng: -57.6470 };

function icono(L: typeof import('leaflet'), color: string, texto = '') {
  return L.divIcon({
    className: '',
    html: `<div style="width:26px;height:26px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:${color};border:3px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.35);display:grid;place-items:center"><span style="transform:rotate(45deg);color:#fff;font:700 11px sans-serif">${texto}</span></div>`,
    iconSize: [26, 26],
    iconAnchor: [13, 26],
    popupAnchor: [0, -24],
  });
}

function capa(L: typeof import('leaflet'), mapa: LMapa) {
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  }).addTo(mapa);
}

/** Mapa con un pin que se arrastra (o se toca el mapa para moverlo). */
export function MapaPin({
  lat,
  lng,
  onChange,
  alto = 280,
  zoomInicial,
}: {
  lat: number | null;
  lng: number | null;
  onChange: (lat: number, lng: number) => void;
  alto?: number;
  zoomInicial?: number;
}) {
  const div = useRef<HTMLDivElement>(null);
  const mapa = useRef<LMapa | null>(null);
  const pin = useRef<Marker | null>(null);
  const cb = useRef(onChange);
  cb.current = onChange;

  useEffect(() => {
    let vivo = true;
    import('leaflet').then((L) => {
      if (!vivo || !div.current || mapa.current) return;
      const tiene = lat != null && lng != null;
      const centro = tiene ? { lat: lat as number, lng: lng as number } : ASUNCION;
      const m = L.map(div.current, { scrollWheelZoom: false }).setView(centro, zoomInicial ?? (tiene ? 16 : 12));
      capa(L, m);
      const mk = L.marker(centro, { draggable: true, icon: icono(L, '#6B01C5') }).addTo(m);
      if (!tiene) mk.setOpacity(0.45);
      mk.on('dragend', () => {
        const p = mk.getLatLng();
        mk.setOpacity(1);
        cb.current(p.lat, p.lng);
      });
      m.on('click', (ev) => {
        mk.setLatLng(ev.latlng).setOpacity(1);
        cb.current(ev.latlng.lat, ev.latlng.lng);
      });
      mapa.current = m;
      pin.current = mk;
    });
    return () => {
      vivo = false;
      mapa.current?.remove();
      mapa.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Si el punto cambia desde afuera (ej. "usar mi ubicación"), mover el pin
  useEffect(() => {
    if (lat == null || lng == null || !pin.current || !mapa.current) return;
    const actual = pin.current.getLatLng();
    if (Math.abs(actual.lat - lat) > 1e-6 || Math.abs(actual.lng - lng) > 1e-6) {
      pin.current.setLatLng({ lat, lng }).setOpacity(1);
      // Sin animación: si la persona pasa de paso mientras el mapa se mueve, Leaflet falla al terminarla
      mapa.current.setView({ lat, lng }, Math.max(mapa.current.getZoom(), 15), { animate: false });
    }
  }, [lat, lng]);

  return <div ref={div} style={{ height: alto }} className="z-0 w-full overflow-hidden rounded-2xl bg-lavanda" />;
}

export type Punto = { id: string; lat: number; lng: number; titulo: string; texto?: string; color?: string; letra?: string; href?: string };

/** Mapa con varios puntos (retiros, entregas, sucursales). */
export function MapaPuntos({ puntos, alto = 520, onElegir }: { puntos: Punto[]; alto?: number; onElegir?: (id: string) => void }) {
  const div = useRef<HTMLDivElement>(null);
  const mapa = useRef<LMapa | null>(null);
  const cb = useRef(onElegir);
  cb.current = onElegir;
  const clave = puntos.map((p) => `${p.id}:${p.lat}:${p.lng}`).join('|');

  useEffect(() => {
    let vivo = true;
    import('leaflet').then((L) => {
      if (!vivo || !div.current) return;
      mapa.current?.remove();
      const m = L.map(div.current).setView(CENTRO_PY, 6);
      capa(L, m);
      const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string);
      for (const p of puntos) {
        const mk = L.marker({ lat: p.lat, lng: p.lng }, { icon: icono(L, p.color ?? '#6B01C5', p.letra ?? '') }).addTo(m);
        mk.bindPopup(`<b>${esc(p.titulo)}</b>${p.texto ? `<br>${esc(p.texto)}` : ''}${p.href ? `<br><a href="${esc(p.href)}">Abrir</a>` : ''}`);
        mk.on('click', () => cb.current?.(p.id));
      }
      if (puntos.length) m.fitBounds(L.latLngBounds(puntos.map((p) => [p.lat, p.lng])), { padding: [30, 30], maxZoom: 14 });
      mapa.current = m;
    });
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clave]);

  useEffect(() => () => {
    mapa.current?.remove();
    mapa.current = null;
  }, []);

  return <div ref={div} style={{ height: alto }} className="z-0 w-full overflow-hidden rounded-2xl bg-lavanda" />;
}
