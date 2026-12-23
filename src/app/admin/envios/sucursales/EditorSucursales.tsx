'use client';

import { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { CheckCircle2, Loader2, MapPin, Search } from 'lucide-react';
import { MapaPin, MapaPuntos } from '@/components/envios/Mapa';
import { guardarSucursal, type DatosSucursal } from '../actions';

export type SucursalAdmin = DatosSucursal & { nombre: string; ciudad: string; departamento: string; region: string };

const SERVICIOS: { k: keyof DatosSucursal; t: string }[] = [
  { k: 'recibe_paquetes', t: 'Recibe paquetes' },
  { k: 'entrega_mostrador', t: 'Entrega por mostrador' },
  { k: 'retiro_domicilio', t: 'Retiro a domicilio' },
  { k: 'entrega_domicilio', t: 'Entrega a domicilio' },
];

export function EditorSucursales({ sucursales }: { sucursales: SucursalAdmin[] }) {
  const router = useRouter();
  const [q, setQ] = useState('');
  const [sel, setSel] = useState<SucursalAdmin | null>(sucursales.find((s) => s.lat == null) ?? sucursales[0] ?? null);
  const [error, setError] = useState('');
  const [ok, setOk] = useState(false);
  const [pendiente, start] = useTransition();
  const ubicadas = sucursales.filter((s) => s.lat != null && s.lng != null).length;
  const lista = useMemo(() => {
    const t = q.trim().toLowerCase();
    return sucursales.filter((s) => !t || `${s.nombre} ${s.ciudad} ${s.departamento}`.toLowerCase().includes(t));
  }, [q, sucursales]);

  function elegir(s: SucursalAdmin) {
    setSel({ ...s });
    setError('');
    setOk(false);
  }

  function guardar() {
    if (!sel) return;
    setError('');
    start(async () => {
      const r = await guardarSucursal(sel);
      if (r.error) setError(r.error);
      else {
        setOk(true);
        const siguiente = sucursales.find((s) => s.id !== sel.id && s.lat == null);
        router.refresh();
        if (siguiente) setTimeout(() => elegir(siguiente), 600);
      }
    });
  }

  return (
    <div className="space-y-4">
      <div className="tarjeta p-4 text-sm text-carbon-500">
        <p>
          <b className="text-violeta">{ubicadas} de {sucursales.length}</b> sucursales ubicadas en el mapa. Elegí una, arrastrá el pin hasta la puerta (o tocá el mapa) y guardá.
          Solo ubicá las que confirmaste: el punto lo usan el checkout, el mapa operativo y la regla de 40 km.
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
        <aside className="tarjeta p-3">
          <label className="relative block">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-carbon-300" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar sucursal o ciudad" className="campo h-10 pl-9" />
          </label>
          <ul className="mt-2 max-h-[560px] overflow-auto text-sm">
            {lista.map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  onClick={() => elegir(s)}
                  className={`flex w-full items-center gap-2 rounded-xl px-2 py-1.5 text-left ${sel?.id === s.id ? 'bg-lavanda font-bold text-violeta' : 'hover:bg-fondo'} ${s.activo ? '' : 'opacity-50'}`}
                >
                  {s.lat != null ? <CheckCircle2 className="h-4 w-4 shrink-0 text-ok" /> : <MapPin className="h-4 w-4 shrink-0 text-carbon-300" />}
                  <span className="flex-1">{s.nombre}<span className="block text-[11px] font-normal text-carbon-500">{s.departamento}</span></span>
                </button>
              </li>
            ))}
          </ul>
        </aside>

        {sel && (
          <section className="tarjeta space-y-3 p-4 text-sm">
            <div className="flex flex-wrap items-baseline gap-2">
              <h2 className="text-lg font-extrabold text-tinta">{sel.nombre}</h2>
              <span className="text-carbon-500">{sel.ciudad} · {sel.departamento}</span>
            </div>
            <MapaPin
              key={sel.id}
              lat={sel.lat != null ? Number(sel.lat) : null}
              lng={sel.lng != null ? Number(sel.lng) : null}
              alto={340}
              onChange={(lat, lng) => {
                setOk(false);
                setSel((x) => (x ? { ...x, lat, lng } : x));
              }}
            />
            <p className="text-[12px] text-carbon-500">
              {sel.lat != null ? `Punto: ${Number(sel.lat).toFixed(5)}, ${Number(sel.lng).toFixed(5)}` : 'Todavía sin ubicar.'} Dirección según la transportadora: {sel.direccion || '—'}
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <label>
                <span className="etiqueta-campo">Dirección</span>
                <input className="campo" value={sel.direccion} onChange={(e) => setSel({ ...sel, direccion: e.target.value })} />
              </label>
              <label>
                <span className="etiqueta-campo">Teléfono</span>
                <input className="campo" value={sel.telefono ?? ''} onChange={(e) => setSel({ ...sel, telefono: e.target.value })} />
              </label>
              <label className="sm:col-span-2">
                <span className="etiqueta-campo">Horarios</span>
                <input className="campo" value={sel.horarios} onChange={(e) => setSel({ ...sel, horarios: e.target.value })} placeholder="L-V 7:30 a 18:00 · Sáb 7:30 a 12:00" />
              </label>
              <label>
                <span className="etiqueta-campo">Cobertura</span>
                <input className="campo" value={sel.cobertura} onChange={(e) => setSel({ ...sel, cobertura: e.target.value })} placeholder="Ciudades que atiende" />
              </label>
              <label>
                <span className="etiqueta-campo">Restricciones</span>
                <input className="campo" value={sel.restricciones} onChange={(e) => setSel({ ...sel, restricciones: e.target.value })} placeholder="Peso máximo, días sin atención…" />
              </label>
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-2">
              {SERVICIOS.map((x) => (
                <label key={x.k} className="flex items-center gap-2 font-semibold">
                  <input type="checkbox" className="h-4 w-4 accent-violeta" checked={!!sel[x.k]} onChange={(e) => setSel({ ...sel, [x.k]: e.target.checked })} /> {x.t}
                </label>
              ))}
              <label className="flex items-center gap-2 font-semibold">
                <input type="checkbox" className="h-4 w-4 accent-violeta" checked={sel.activo} onChange={(e) => setSel({ ...sel, activo: e.target.checked })} /> Se ofrece en el checkout
              </label>
            </div>
            <div className="flex items-center gap-3">
              <button type="button" onClick={guardar} disabled={pendiente} className="btn-primario h-11 px-5">
                {pendiente && <Loader2 className="h-4 w-4 animate-spin" />} Guardar sucursal
              </button>
              {ok && <span className="flex items-center gap-1 font-bold text-ok"><CheckCircle2 className="h-4 w-4" /> Guardada</span>}
              {error && <span className="text-error">{error}</span>}
            </div>
          </section>
        )}
      </div>

      {ubicadas > 0 && (
        <section className="tarjeta p-3">
          <p className="mb-2 px-1 text-sm font-extrabold text-violeta">Todas las sucursales ubicadas</p>
          <MapaPuntos
            alto={420}
            puntos={sucursales.filter((s) => s.lat != null && s.lng != null).map((s) => ({ id: s.id, lat: Number(s.lat), lng: Number(s.lng), titulo: s.nombre, texto: s.ciudad, letra: 'S' }))}
            onElegir={(id) => {
              const s = sucursales.find((x) => x.id === id);
              if (s) elegir(s);
            }}
          />
        </section>
      )}
    </div>
  );
}
