'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { gs } from '@/lib/format';
import { DECLARACION_TEXTO, DECLARACION_VERSION, type CategoriaPe, type Sucursal, type TramoPe } from '@/lib/enviosPropios';
import { coordsDeLink } from '@/lib/envios';
import { Aviso } from '@/components/ui/Aviso';
import { PinUbicacion } from '@/components/enviosPropios/PinUbicacion';
import { SubirArchivos } from '@/components/enviosPropios/SubirArchivos';
import { crearEnvio } from '../actions';

function manana() {
  const d = new Date(Date.now() + 86400000);
  return d.toISOString().slice(0, 10);
}

export function FormEnvio({
  usuarioId,
  sucursales,
  categorias,
  tramos,
  topeGs,
  pesoMax,
  volMax,
  direccionPrincipal,
}: {
  usuarioId: string;
  sucursales: Sucursal[];
  categorias: CategoriaPe[];
  tramos: TramoPe[];
  topeGs: number;
  pesoMax: number;
  volMax: number;
  direccionPrincipal: string;
}) {
  const router = useRouter();
  const [d, setD] = useState({
    pedido_externo: '',
    sucursal_id: '',
    retiro_fecha: manana(),
    retiro_desde: '',
    retiro_hasta: '',
    dest_nombre: '',
    dest_telefono: '',
    dest_direccion: '',
    dest_ciudad: '',
    dest_referencia: '',
    entrega_desde: '',
    entrega_hasta: '',
    categoria: categorias[0]?.id ?? 'ropa',
    contenido: '',
    cantidad: '1',
    valor_declarado_gs: '',
    peso_kg: '',
    largo_cm: '',
    ancho_cm: '',
    alto_cm: '',
    precinto: '',
  });
  const [fragil, setFragil] = useState(false);
  const [lat, setLat] = useState<number | null>(null);
  const [lng, setLng] = useState<number | null>(null);
  const [sinPin, setSinPin] = useState(false);
  const [link, setLink] = useState('');
  const [fotos, setFotos] = useState<string[]>([]);
  const [respaldo, setRespaldo] = useState<string[]>([]);
  const [acepta, setAcepta] = useState(false);
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);
  const campo = (k: keyof typeof d) => ({
    value: d[k],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setD({ ...d, [k]: e.target.value }),
  });
  const n = (v: string) => Number(v.replace(',', '.').replace(/[^\d.]/g, '')) || 0;
  const vol = (n(d.largo_cm) * n(d.ancho_cm) * n(d.alto_cm)) / 1000;

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!sinPin && (lat == null || lng == null)) return setError('Marcá en el mapa dónde se entrega, o elegí "Que lo marque el destinatario".');
    if (!acepta) return setError('Tenés que aceptar la declaración de contenido.');
    setGuardando(true);
    const r = await crearEnvio({
      ...d,
      cantidad: n(d.cantidad) || 1,
      valor_declarado_gs: n(d.valor_declarado_gs),
      peso_kg: n(d.peso_kg),
      largo_cm: n(d.largo_cm),
      ancho_cm: n(d.ancho_cm),
      alto_cm: n(d.alto_cm),
      fragil,
      dest_lat: sinPin ? null : lat,
      dest_lng: sinPin ? null : lng,
      fotos,
      respaldo_valor: respaldo,
      declaracion_version: DECLARACION_VERSION,
      acepta_declaracion: acepta,
    });
    setGuardando(false);
    if (r.error) return setError(r.error);
    router.push(`/envios/comercio/envios/${r.id}${r.aviso ? '?aviso=1' : ''}`);
  }

  return (
    <form onSubmit={enviar} className="space-y-4">
      <section className="tarjeta grid gap-3 p-5 sm:grid-cols-2">
        <h2 className="text-lg font-extrabold text-violeta sm:col-span-2">Retiro</h2>
        <label><span className="etiqueta-campo">Tu número de pedido (opcional)</span><input className="campo" maxLength={40} placeholder="Ej. 1043 o IG-ana" {...campo('pedido_externo')} /></label>
        <label>
          <span className="etiqueta-campo">Desde dónde sale</span>
          <select className="campo" {...campo('sucursal_id')}>
            <option value="">{direccionPrincipal}</option>
            {sucursales.map((s) => <option key={s.id} value={s.id}>{s.nombre}: {s.direccion}</option>)}
          </select>
        </label>
        <label><span className="etiqueta-campo">Fecha de retiro *</span><input className="campo" type="date" min={new Date().toISOString().slice(0, 10)} required {...campo('retiro_fecha')} /></label>
        <div className="grid grid-cols-2 gap-2">
          <label><span className="etiqueta-campo">Desde</span><input className="campo" type="time" {...campo('retiro_desde')} /></label>
          <label><span className="etiqueta-campo">Hasta</span><input className="campo" type="time" {...campo('retiro_hasta')} /></label>
        </div>
      </section>

      <section className="tarjeta grid gap-3 p-5 sm:grid-cols-2">
        <h2 className="text-lg font-extrabold text-violeta sm:col-span-2">Destinatario</h2>
        <label><span className="etiqueta-campo">Nombre y apellido *</span><input className="campo" required maxLength={120} {...campo('dest_nombre')} /></label>
        <label><span className="etiqueta-campo">Celular (WhatsApp) *</span><input className="campo" required inputMode="tel" maxLength={30} {...campo('dest_telefono')} /></label>
        <label className="sm:col-span-2"><span className="etiqueta-campo">Dirección</span><input className="campo" maxLength={200} {...campo('dest_direccion')} /></label>
        <label><span className="etiqueta-campo">Ciudad</span><input className="campo" maxLength={60} {...campo('dest_ciudad')} /></label>
        <label><span className="etiqueta-campo">Referencia</span><input className="campo" maxLength={200} placeholder="Casa de rejas negras…" {...campo('dest_referencia')} /></label>
        <div className="grid grid-cols-2 gap-2 sm:col-span-2 sm:max-w-sm">
          <label><span className="etiqueta-campo">Recibe desde</span><input className="campo" type="time" {...campo('entrega_desde')} /></label>
          <label><span className="etiqueta-campo">Hasta</span><input className="campo" type="time" {...campo('entrega_hasta')} /></label>
        </div>
        <label className="flex items-center gap-2 text-sm sm:col-span-2">
          <input type="checkbox" checked={sinPin} onChange={(e) => setSinPin(e.target.checked)} />
          Que lo marque el destinatario (le mandás el enlace y el precio se calcula cuando lo marque)
        </label>
        {!sinPin && (
          <div className="space-y-2 sm:col-span-2">
            <PinUbicacion lat={lat} lng={lng} onChange={(a, b) => { setLat(a); setLng(b); }} titulo="Dónde se entrega: mové el pin hasta la puerta" />
            <input
              className="campo"
              placeholder="o pegá el link de ubicación que te mandó por WhatsApp"
              value={link}
              onChange={(e) => {
                setLink(e.target.value);
                const c = coordsDeLink(e.target.value);
                if (c) { setLat(c.lat); setLng(c.lng); }
              }}
            />
          </div>
        )}
      </section>

      <section className="tarjeta grid gap-3 p-5 sm:grid-cols-3">
        <h2 className="text-lg font-extrabold text-violeta sm:col-span-3">Paquete</h2>
        <label>
          <span className="etiqueta-campo">Categoría *</span>
          <select className="campo" {...campo('categoria')}>{categorias.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select>
        </label>
        <label className="sm:col-span-2"><span className="etiqueta-campo">Qué contiene *</span><input className="campo" required maxLength={300} placeholder="Ej. 2 remeras talle M y un jean" {...campo('contenido')} /></label>
        <label><span className="etiqueta-campo">Cantidad de productos</span><input className="campo" inputMode="numeric" {...campo('cantidad')} /></label>
        <label><span className="etiqueta-campo">Valor real (Gs) * · máx. {gs(topeGs)}</span><input className="campo" required inputMode="numeric" {...campo('valor_declarado_gs')} /></label>
        <label><span className="etiqueta-campo">Peso (kg) * · máx. {pesoMax}</span><input className="campo" required inputMode="decimal" {...campo('peso_kg')} /></label>
        <label><span className="etiqueta-campo">Largo (cm) *</span><input className="campo" required inputMode="decimal" {...campo('largo_cm')} /></label>
        <label><span className="etiqueta-campo">Ancho (cm) *</span><input className="campo" required inputMode="decimal" {...campo('ancho_cm')} /></label>
        <label><span className="etiqueta-campo">Alto (cm) *</span><input className="campo" required inputMode="decimal" {...campo('alto_cm')} /></label>
        <p className={`text-[12px] sm:col-span-3 ${vol > volMax ? 'font-semibold text-error' : 'text-carbon-500'}`}>Volumen: {vol.toFixed(1)} litros (máximo {volMax}).</p>
        <label><span className="etiqueta-campo">N° de precinto (si usás)</span><input className="campo" maxLength={40} {...campo('precinto')} /></label>
        <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" checked={fragil} onChange={(e) => setFragil(e.target.checked)} /> Tiene partes delicadas (manipular con cuidado)</label>
        <div className="sm:col-span-3">
          <span className="etiqueta-campo">Fotos de los productos y del paquete cerrado (recomendado)</span>
          <SubirArchivos bucket="envios" usuarioId={usuarioId} prefijo="pe-foto" rutas={fotos} onChange={setFotos} />
        </div>
        <div className="sm:col-span-3">
          <span className="etiqueta-campo">Factura o comprobante del valor (recomendado)</span>
          <SubirArchivos bucket="envios" usuarioId={usuarioId} prefijo="pe-valor" rutas={respaldo} onChange={setRespaldo} max={2} texto="Adjuntar comprobante" />
        </div>
        <Aviso tipo="info">El embalaje lo preparás vos, bien cerrado. El conductor puede rechazar paquetes abiertos, dañados o distintos a lo declarado.</Aviso>
      </section>

      <section className="tarjeta space-y-3 p-5">
        <h2 className="text-lg font-extrabold text-violeta">Declaración de contenido</h2>
        <ul className="list-disc space-y-1 pl-5 text-sm">{DECLARACION_TEXTO.map((t) => <li key={t}>{t}</li>)}</ul>
        <label className="flex items-start gap-2 text-sm font-semibold">
          <input type="checkbox" className="mt-1" checked={acepta} onChange={(e) => setAcepta(e.target.checked)} />
          <span>Declaro que todo lo anterior es cierto y acepto las <Link href="/envios/condiciones/comercio" target="_blank" className="text-violeta underline">condiciones</Link>.</span>
        </label>
        <p className="text-[12px] text-carbon-500">
          Precio por distancia por calle: {tramos.map((t) => `hasta ${t.hasta_km} km ${gs(t.precio_gs)}`).join(' · ')}. Se confirma antes de pagar.
        </p>
        {error && <Aviso tipo="error">{error}</Aviso>}
        <button className="btn-primario h-12 w-full sm:w-auto sm:px-8" disabled={guardando}>
          {guardando ? <Loader2 className="h-5 w-5 animate-spin" /> : 'Guardar y cotizar'}
        </button>
      </section>
    </form>
  );
}
