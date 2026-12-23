'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { CATEGORIAS } from '@/lib/catalogo';
import { CUOTAS_POSIBLES, DIAS, EXPLICA_TIPO, MEDIOS, MODALIDADES, SEGMENTOS, TIPOS_PROMO } from '@/lib/financieras';
import { Aviso } from '@/components/ui/Aviso';
import { guardarPromo } from '../actions';

export type PromoForm = {
  id: string; nombre: string; entidad_id: string; tipo: string; tarjetas: string[]; procesadora: string; medios: string[];
  descuento_pct: number; reintegro_pct: number; monto_fijo_gs: number; compra_minima_gs: number; tope_operacion_gs: number | null;
  tope_cliente_gs: number | null; tope_mensual_gs: number | null; max_operaciones: number | null; presupuesto_gs: number | null;
  dias: number[]; hora_desde: string | null; hora_hasta: string | null; categorias: string[]; tiendas: string[]; modalidades: string[];
  cuotas: number[]; segmento: string; desde: string; hasta: string | null; acumula_multiplica: boolean; acumula_club: boolean;
  acumula_cupones: boolean; acreditacion_dias: number | null; financia_entidad_pct: number; financia_tienda_pct: number;
  financia_pasamanos_pct: number; financia_otro_pct: number; financia_otro_nombre: string; costos_adicionales: string;
  condiciones: string; enlace_url: string; autorizacion_comercial: boolean; compatibilidad_tecnica: boolean; estado: string;
  abierta_tiendas?: boolean;
};

const n = (v: number | null | undefined) => (v ? String(v) : '');

export function FormPromo({
  inicial,
  entidades,
  tiendas,
  entidadInicial,
}: {
  inicial?: PromoForm;
  entidades: { id: string; nombre: string; estado: string }[];
  tiendas: { perfil_id: string; alias: string }[];
  entidadInicial?: string;
}) {
  const router = useRouter();
  const [tipo, setTipo] = useState(inicial?.tipo ?? 'reintegro');
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [fin, setFin] = useState({
    entidad: inicial?.financia_entidad_pct ?? 100,
    tienda: inicial?.financia_tienda_pct ?? 0,
    pasamanos: inicial?.financia_pasamanos_pct ?? 0,
    otro: inicial?.financia_otro_pct ?? 0,
  });
  const suma = fin.entidad + fin.tienda + fin.pasamanos + fin.otro;
  const [abierta, setAbierta] = useState(inicial?.abierta_tiendas ?? false);
  const porAdhesion = abierta || fin.tienda > 0;
  const publicada = inicial?.estado === 'publicada';

  async function enviar(f: FormData) {
    setError('');
    setGuardando(true);
    const r = await guardarPromo(f);
    setGuardando(false);
    if (r.error) return setError(r.error);
    router.push('/admin/financieras/promociones');
    router.refresh();
  }

  const marcado = (lista: (string | number)[] | undefined, v: string | number, porDefecto = false) => (inicial ? (lista ?? []).includes(v as never) : porDefecto);

  return (
    <form action={enviar} className="tarjeta max-w-4xl space-y-5 p-5">
      <h2 className="text-lg font-extrabold text-tinta">{inicial ? `Editar ${inicial.nombre}` : 'Nueva promoción bancaria'}</h2>
      {inicial && <input type="hidden" name="id" value={inicial.id} />}

      <div className="grid gap-4 sm:grid-cols-3">
        <Campo label="Nombre de la promoción" ancho>
          <input name="nombre" required defaultValue={inicial?.nombre} className="campo" placeholder="Martes 20% de reintegro" />
        </Campo>
        <Campo label="Entidad participante">
          <select name="entidad_id" required defaultValue={inicial?.entidad_id ?? entidadInicial ?? ''} className="campo">
            <option value="">Elegí…</option>
            {entidades.map((e) => (
              <option key={e.id} value={e.id}>{e.nombre}{e.estado === 'suspendida' ? ' (suspendida)' : ''}</option>
            ))}
          </select>
        </Campo>
        <Campo label="Tipo de promoción">
          <select name="tipo" value={tipo} onChange={(e) => setTipo(e.target.value)} className="campo">
            {Object.entries(TIPOS_PROMO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Campo>
        <p className="self-end pb-2 text-[12px] text-carbon-500 sm:col-span-2">{EXPLICA_TIPO[tipo]}</p>
      </div>

      <fieldset className="space-y-3 rounded-2xl bg-lavanda/30 p-4">
        <legend className="px-1 text-sm font-extrabold text-violeta">Beneficio</legend>
        <div className="grid gap-4 sm:grid-cols-3">
          <Campo label="% de descuento inmediato"><input name="descuento_pct" inputMode="decimal" defaultValue={n(inicial?.descuento_pct)} className="campo" /></Campo>
          <Campo label="% de reintegro"><input name="reintegro_pct" inputMode="decimal" defaultValue={n(inicial?.reintegro_pct)} className="campo" /></Campo>
          <Campo label="Importe fijo (Gs.)"><input name="monto_fijo_gs" inputMode="numeric" defaultValue={n(inicial?.monto_fijo_gs)} className="campo" /></Campo>
          <Campo label="Compra mínima (Gs.)"><input name="compra_minima_gs" inputMode="numeric" defaultValue={n(inicial?.compra_minima_gs)} className="campo" /></Campo>
          <Campo label="Tope por operación (Gs.)"><input name="tope_operacion_gs" inputMode="numeric" defaultValue={n(inicial?.tope_operacion_gs)} className="campo" /></Campo>
          <Campo label="Tope por cliente (Gs.)"><input name="tope_cliente_gs" inputMode="numeric" defaultValue={n(inicial?.tope_cliente_gs)} className="campo" /></Campo>
          <Campo label="Tope mensual (Gs.)"><input name="tope_mensual_gs" inputMode="numeric" defaultValue={n(inicial?.tope_mensual_gs)} className="campo" /></Campo>
          <Campo label="Cantidad máxima de operaciones"><input name="max_operaciones" inputMode="numeric" defaultValue={n(inicial?.max_operaciones)} className="campo" /></Campo>
          <Campo label="Presupuesto total (Gs.)"><input name="presupuesto_gs" inputMode="numeric" defaultValue={n(inicial?.presupuesto_gs)} className="campo" /></Campo>
          <Campo label="Reintegro acreditado en (días)"><input name="acreditacion_dias" inputMode="numeric" defaultValue={n(inicial?.acreditacion_dias)} className="campo" /></Campo>
        </div>
        <div>
          <span className="etiqueta-campo">Cantidad de cuotas</span>
          <div className="flex flex-wrap gap-3 text-sm">
            {CUOTAS_POSIBLES.map((c) => (
              <label key={c} className="flex items-center gap-1.5">
                <input type="checkbox" name={`cuota_${c}`} defaultChecked={marcado(inicial?.cuotas, c)} className="h-4 w-4 accent-violeta" /> {c === 1 ? '1 pago' : `${c} cuotas`}
              </label>
            ))}
          </div>
        </div>
      </fieldset>

      <fieldset className="space-y-3 rounded-2xl bg-lavanda/30 p-4">
        <legend className="px-1 text-sm font-extrabold text-violeta">Medio de pago</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <Campo label="Tarjetas elegibles (vacío = todas las de la entidad)"><input name="tarjetas" defaultValue={inicial?.tarjetas.join(', ')} className="campo" placeholder="Visa, Mastercard" /></Campo>
          <Campo label="Procesadora requerida"><input name="procesadora" defaultValue={inicial?.procesadora} className="campo" placeholder="Bancard" /></Campo>
        </div>
        <div className="flex flex-wrap gap-4 text-sm">
          {Object.entries(MEDIOS).map(([k, v]) => (
            <label key={k} className="flex items-center gap-1.5"><input type="checkbox" name={`medio_${k}`} defaultChecked={marcado(inicial?.medios, k, k === 'credito')} className="h-4 w-4 accent-violeta" /> {v}</label>
          ))}
        </div>
      </fieldset>

      <fieldset className="space-y-3 rounded-2xl bg-lavanda/30 p-4">
        <legend className="px-1 text-sm font-extrabold text-violeta">Dónde y cuándo aplica</legend>
        <div className="flex flex-wrap gap-4 text-sm">
          {Object.entries(MODALIDADES).map(([k, v]) => (
            <label key={k} className="flex items-center gap-1.5"><input type="checkbox" name={`mod_${k}`} defaultChecked={marcado(inicial?.modalidades, k, k === 'marketplace')} className="h-4 w-4 accent-violeta" /> {v}</label>
          ))}
        </div>
        <div>
          <span className="etiqueta-campo">Categorías (ninguna marcada = todas)</span>
          <div className="flex flex-wrap gap-3 text-sm">
            {CATEGORIAS.map((c) => (
              <label key={c.slug} className="flex items-center gap-1.5"><input type="checkbox" name={`cat_${c.slug}`} defaultChecked={marcado(inicial?.categorias, c.slug)} className="h-4 w-4 accent-violeta" /> {c.nombre}</label>
            ))}
          </div>
        </div>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="abierta_tiendas" checked={porAdhesion} disabled={fin.tienda > 0} onChange={(e) => setAbierta(e.target.checked)} className="mt-0.5 h-4 w-4 accent-violeta" />
          <span>
            <b>Las tiendas Profesional se suman voluntariamente</b>
            <span className="block text-[12px] text-carbon-500">
              La campaña aparece en el panel de cada tienda con sus condiciones y el neto estimado; solo aplica a las que se sumen.
              {fin.tienda > 0 ? ' Obligatorio porque la tienda paga una parte.' : ''}
            </span>
          </span>
        </label>
        {porAdhesion && fin.tienda > 0 && <input type="hidden" name="abierta_tiendas" value="on" />}
        {!porAdhesion && (
          <Campo label="Limitar a estas tiendas (ninguna = todas)">
            <select name="tiendas" multiple defaultValue={inicial?.tiendas ?? []} className="campo h-28">
              {tiendas.map((t) => <option key={t.perfil_id} value={t.perfil_id}>{t.alias}</option>)}
            </select>
          </Campo>
        )}
        <div className="grid gap-4 sm:grid-cols-4">
          <Campo label="Desde"><input type="date" name="desde" defaultValue={inicial?.desde} className="campo" /></Campo>
          <Campo label="Hasta (opcional)"><input type="date" name="hasta" defaultValue={inicial?.hasta ?? ''} className="campo" /></Campo>
          <Campo label="Hora desde (opcional)"><input type="time" name="hora_desde" defaultValue={inicial?.hora_desde?.slice(0, 5) ?? ''} className="campo" /></Campo>
          <Campo label="Hora hasta (opcional)"><input type="time" name="hora_hasta" defaultValue={inicial?.hora_hasta?.slice(0, 5) ?? ''} className="campo" /></Campo>
        </div>
        <div>
          <span className="etiqueta-campo">Días (ninguno marcado = todos)</span>
          <div className="flex flex-wrap gap-3 text-sm">
            {DIAS.map((d, i) => (
              <label key={d} className="flex items-center gap-1.5"><input type="checkbox" name={`dia_${i}`} defaultChecked={marcado(inicial?.dias, i)} className="h-4 w-4 accent-violeta" /> {d}</label>
            ))}
          </div>
        </div>
        <Campo label="Para quién">
          <select name="segmento" defaultValue={inicial?.segmento ?? 'todos'} className="campo max-w-xs">
            {Object.entries(SEGMENTOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Campo>
        <div className="flex flex-wrap gap-4 text-sm">
          <label className="flex items-center gap-1.5"><input type="checkbox" name="acumula_multiplica" defaultChecked={inicial?.acumula_multiplica ?? true} className="h-4 w-4 accent-violeta" /> Acumulable con Multiplica</label>
          <label className="flex items-center gap-1.5"><input type="checkbox" name="acumula_club" defaultChecked={inicial?.acumula_club ?? true} className="h-4 w-4 accent-violeta" /> Acumulable con el Club</label>
          <label className="flex items-center gap-1.5"><input type="checkbox" name="acumula_cupones" defaultChecked={inicial?.acumula_cupones ?? false} className="h-4 w-4 accent-violeta" /> Acumulable con cupones</label>
        </div>
      </fieldset>

      <fieldset className="space-y-3 rounded-2xl bg-lavanda/30 p-4">
        <legend className="px-1 text-sm font-extrabold text-violeta">Quién la paga (tiene que sumar 100%)</legend>
        <div className="grid gap-4 sm:grid-cols-5">
          <Campo label="La entidad %"><input name="financia_entidad_pct" inputMode="decimal" value={fin.entidad} onChange={(e) => setFin({ ...fin, entidad: Number(e.target.value) || 0 })} className="campo" /></Campo>
          <Campo label="La tienda %"><input name="financia_tienda_pct" inputMode="decimal" value={fin.tienda} onChange={(e) => setFin({ ...fin, tienda: Number(e.target.value) || 0 })} className="campo" /></Campo>
          <Campo label="Pasamanos %"><input name="financia_pasamanos_pct" inputMode="decimal" value={fin.pasamanos} onChange={(e) => setFin({ ...fin, pasamanos: Number(e.target.value) || 0 })} className="campo" /></Campo>
          <Campo label="Otro aliado %"><input name="financia_otro_pct" inputMode="decimal" value={fin.otro} onChange={(e) => setFin({ ...fin, otro: Number(e.target.value) || 0 })} className="campo" /></Campo>
          <Campo label="Nombre del otro aliado"><input name="financia_otro_nombre" defaultValue={inicial?.financia_otro_nombre} className="campo" placeholder="Bancard, transportadora…" /></Campo>
        </div>
        <p className={`text-[12px] font-bold ${suma === 100 ? 'text-ok' : 'text-error'}`}>Suma: {suma}%</p>
        {fin.tienda > 0 && <p className="text-[12px] text-carbon-500">La parte de la tienda solo se aplica a las tiendas que se sumaron. Nunca se le cobra a una tienda sin su aceptación.</p>}
        {fin.pasamanos > 0 && <Aviso tipo="alerta">Pasamanos pone {fin.pasamanos}%. Necesita un presupuesto total y tu aprobación; lo normal es 0%.</Aviso>}
        <Campo label="Costos adicionales (interno)"><textarea name="costos_adicionales" rows={2} defaultValue={inicial?.costos_adicionales} className="campo" placeholder="Comisión extra por cuotas, acreditación anticipada…" /></Campo>
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <Campo label="Bases y condiciones (se muestran al público)"><textarea name="condiciones" rows={3} defaultValue={inicial?.condiciones} className="campo" /></Campo>
        <Campo label="Enlace oficial de la promoción (https://…)"><input name="enlace_url" defaultValue={inicial?.enlace_url} className="campo" /></Campo>
      </div>

      <fieldset className="space-y-2 rounded-2xl border-2 border-violeta/20 p-4 text-sm">
        <legend className="px-1 text-sm font-extrabold text-violeta">Antes de publicar</legend>
        <label className="flex items-center gap-2"><input type="checkbox" name="autorizacion_comercial" defaultChecked={inicial?.autorizacion_comercial} className="h-4 w-4 accent-violeta" /> Tenemos la autorización comercial de la entidad (por escrito)</label>
        <label className="flex items-center gap-2"><input type="checkbox" name="compatibilidad_tecnica" defaultChecked={inicial?.compatibilidad_tecnica} className="h-4 w-4 accent-violeta" /> Compatibilidad técnica confirmada (se puede pagar así en Pasamanos)</label>
        <p className="text-[12px] text-carbon-500">Sin las dos marcas la promoción no se puede publicar.{publicada ? ' Está publicada: para desmarcarlas, primero pausala.' : ''}</p>
      </fieldset>

      {error && <Aviso tipo="error">{error}</Aviso>}
      <button disabled={guardando} className="btn-primario w-full">{guardando ? 'Guardando…' : 'Guardar promoción'}</button>
      {!inicial && <p className="text-center text-[12px] text-carbon-500">Se guarda como borrador. La aprobás y publicás desde la lista.</p>}
    </form>
  );
}

function Campo({ label, children, ancho }: { label: string; children: React.ReactNode; ancho?: boolean }) {
  return (
    <label className={`block ${ancho ? 'sm:col-span-1' : ''}`}>
      <span className="etiqueta-campo">{label}</span>
      {children}
    </label>
  );
}
