'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { gs } from '@/lib/format';
import type { Nivel, TipoVehiculo } from '@/lib/enviosPropios';
import { Aviso } from '@/components/ui/Aviso';
import { guardarParametros } from '../actions';

type Ajustes = Record<string, number>;
type Zona = { departamento: string; activo: boolean };

const AJUSTES: { k: string; n: string; ayuda: string }[] = [
  { k: 'pe_tope_paquete_gs', n: 'Tope sin seguro por paquete (Gs)', ayuda: 'Se aplica a todos mientras no haya póliza.' },
  { k: 'pe_tope_ruta_gs', n: 'Tope sin seguro por ruta (Gs)', ayuda: 'Valor acumulado que lleva un conductor a la vez.' },
  { k: 'pe_precio_combustible_gs', n: 'Precio del litro de nafta (Gs)', ayuda: 'Para calcular el costo del conductor.' },
  { k: 'pe_aviso_vencimiento_dias', n: 'Avisar vencimientos con (días)', ayuda: 'Antes de que venza un documento.' },
  { k: 'pe_radio_km', n: 'Radio máximo de entrega local (km)', ayuda: 'Por calle, desde el punto de retiro.' },
  { k: 'pe_contribucion_obj_gs', n: 'Contribución objetivo por paquete (Gs)', ayuda: 'Lo que debería quedarle a Pasamanos después de los costos directos.' },
  { k: 'pe_peso_max_kg', n: 'Peso máximo por paquete (kg)', ayuda: '' },
  { k: 'pe_volumen_max_l', n: 'Volumen máximo por paquete (litros)', ayuda: 'Largo × ancho × alto ÷ 1000.' },
  { k: 'pe_cotizacion_horas', n: 'La cotización vale (horas)', ayuda: 'Después hay que recotizar antes de pagar.' },
  { k: 'pe_pago_horas', n: 'Plazo para transferir (horas)', ayuda: 'Si no llega, el pago se anula solo.' },
  { k: 'pe_factor_estimado', n: 'Factor sin OpenRouteService', ayuda: 'Línea recta × este número cuando no hay clave o el servicio no responde.' },
  { k: 'pe_max_entregas_ruta', n: 'Entregas máximas por ruta', ayuda: 'Al armar rutas no se pasa de este número.' },
  { k: 'pe_velocidad_kmh', n: 'Velocidad promedio (km/h)', ayuda: 'Para estimar cuánto dura una ruta en la ciudad.' },
  { k: 'pe_minutos_parada', n: 'Minutos por parada', ayuda: 'Estacionar, entregar y confirmar.' },
  { k: 'pe_intentos_codigo', n: 'Intentos del código de recepción', ayuda: 'Después se bloquea la entrega y la desbloquea el admin.' },
  { k: 'pe_reserva_paquete_gs', n: 'Reserva por paquete entregado (Gs)', ayuda: 'Solo registro: fondo para cubrir siniestros sin seguro.' },
  { k: 'pe_liberar_horas', n: 'Soltar una ruta hasta (horas antes)', ayuda: 'Después, el conductor tiene que avisar por WhatsApp.' },
];

export function FormParametros({ ajustes, niveles, tipos, zonas, departamentos }: { ajustes: Ajustes; niveles: Nivel[]; tipos: TipoVehiculo[]; zonas: Zona[]; departamentos: string[] }) {
  const router = useRouter();
  const [a, setA] = useState<Ajustes>(ajustes);
  const [nv, setNv] = useState(niveles);
  const [tp, setTp] = useState(tipos);
  const [zs, setZs] = useState<Zona[]>(departamentos.map((d) => ({ departamento: d, activo: zonas.some((z) => z.departamento === d && z.activo) })));
  const [error, setError] = useState('');
  const [ok, setOk] = useState(false);
  const [guardando, setGuardando] = useState(false);

  async function guardar() {
    setError('');
    setOk(false);
    if (a.pe_modo_prueba === 0 && !confirm('¿Seguro que querés apagar el modo prueba? Solo hacelo con el seguro contratado y los contratos revisados por el abogado.')) return;
    setGuardando(true);
    const r = await guardarParametros({ ajustes: a, niveles: nv, tipos: tp, zonas: zs.filter((z) => z.activo || zonas.some((x) => x.departamento === z.departamento)) });
    setGuardando(false);
    if (r.error) return setError(r.error);
    setOk(true);
    router.refresh();
  }

  const num = (v: string) => Number(v.replace(',', '.').replace(/[^\d.]/g, '')) || 0;

  return (
    <div className="space-y-5">
      <section className="tarjeta space-y-3 p-5">
        <h2 className="text-lg font-extrabold text-violeta">General</h2>
        <label className="flex items-start gap-2 rounded-2xl bg-alerta-bg p-3 text-sm">
          <input type="checkbox" className="mt-1" checked={a.pe_modo_prueba !== 0} onChange={(e) => setA({ ...a, pe_modo_prueba: e.target.checked ? 1 : 0 })} />
          <span><b>Modo prueba</b>: sin mercadería real. Apagarlo recién con el seguro contratado y los contratos revisados por el abogado.</span>
        </label>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {AJUSTES.map((x) => (
            <label key={x.k}>
              <span className="etiqueta-campo">{x.n}</span>
              <input className="campo" inputMode="decimal" defaultValue={a[x.k] ?? 0} onChange={(e) => setA({ ...a, [x.k]: num(e.target.value) })} />
              <span className="text-[11px] text-carbon-500">{x.ayuda}</span>
            </label>
          ))}
        </div>
      </section>

      <section className="tarjeta space-y-3 p-5">
        <h2 className="text-lg font-extrabold text-violeta">Zonas del piloto</h2>
        <div className="flex flex-wrap gap-2">
          {zs.map((z, i) => (
            <button key={z.departamento} type="button" className={`chip ${z.activo ? 'chip-activo' : ''}`} onClick={() => setZs(zs.map((x, j) => (j === i ? { ...x, activo: !x.activo } : x)))}>{z.departamento}</button>
          ))}
        </div>
      </section>

      <section className="tarjeta space-y-3 overflow-x-auto p-5">
        <h2 className="text-lg font-extrabold text-violeta">Niveles de conductor</h2>
        <p className="text-[13px] text-carbon-500">Se usa siempre el menor entre el nivel, el tope del vehículo y el tope sin seguro. 0 = no habilitado todavía.</p>
        <table className="w-full text-sm">
          <thead><tr className="text-left text-[12px] text-carbon-500"><th className="py-1">Nivel</th><th>Por paquete (Gs)</th><th>Por ruta (Gs)</th></tr></thead>
          <tbody>
            {nv.map((n, i) => (
              <tr key={n.codigo}>
                <td className="py-1 pr-2 font-bold text-violeta">{n.nombre}</td>
                <td className="pr-2"><input className="campo h-9" inputMode="numeric" value={n.tope_paquete_gs} onChange={(e) => setNv(nv.map((x, j) => (j === i ? { ...x, tope_paquete_gs: num(e.target.value) } : x)))} /></td>
                <td><input className="campo h-9" inputMode="numeric" value={n.tope_ruta_gs} onChange={(e) => setNv(nv.map((x, j) => (j === i ? { ...x, tope_ruta_gs: num(e.target.value) } : x)))} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="tarjeta space-y-3 overflow-x-auto p-5">
        <h2 className="text-lg font-extrabold text-violeta">Tipos de vehículo (valores de referencia)</h2>
        <p className="text-[13px] text-carbon-500">
          Costo por km = combustible ÷ rendimiento + desgaste. Con nafta a {gs(a.pe_precio_combustible_gs ?? 0)}: {tp.filter((t) => t.consumo_km_l > 0).slice(0, 3).map((t) => `${t.nombre} ${gs(Math.round((a.pe_precio_combustible_gs ?? 0) / t.consumo_km_l + t.desgaste_km_gs))}/km`).join(' · ')}.
        </p>
        <table className="w-full min-w-[760px] text-sm">
          <thead>
            <tr className="text-left text-[12px] text-carbon-500">
              <th className="py-1">Tipo</th><th>Litros</th><th>Kg máx.</th><th>Km/l</th><th>Desgaste Gs/km</th><th>Ganancia Gs/hora</th><th>Ocupación</th><th>Activo</th>
            </tr>
          </thead>
          <tbody>
            {tp.map((t, i) => {
              const set = (k: keyof TipoVehiculo, v: number | boolean) => setTp(tp.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
              return (
                <tr key={t.codigo}>
                  <td className="py-1 pr-2 font-bold text-violeta">{t.nombre}</td>
                  <td className="pr-1"><input className="campo h-9" value={t.capacidad_litros} onChange={(e) => set('capacidad_litros', num(e.target.value))} /></td>
                  <td className="pr-1"><input className="campo h-9" value={t.peso_max_kg} onChange={(e) => set('peso_max_kg', num(e.target.value))} /></td>
                  <td className="pr-1"><input className="campo h-9" value={t.consumo_km_l} onChange={(e) => set('consumo_km_l', num(e.target.value))} /></td>
                  <td className="pr-1"><input className="campo h-9" value={t.desgaste_km_gs} onChange={(e) => set('desgaste_km_gs', num(e.target.value))} /></td>
                  <td className="pr-1"><input className="campo h-9" value={t.remuneracion_hora_gs} onChange={(e) => set('remuneracion_hora_gs', num(e.target.value))} /></td>
                  <td className="pr-1"><input className="campo h-9" value={t.factor_ocupacion} onChange={(e) => set('factor_ocupacion', num(e.target.value))} /></td>
                  <td className="text-center"><input type="checkbox" checked={t.activo} onChange={(e) => set('activo', e.target.checked)} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      {error && <Aviso tipo="error">{error}</Aviso>}
      {ok && <Aviso tipo="ok">Parámetros guardados.</Aviso>}
      <button type="button" className="btn-primario h-12 px-8" onClick={guardar} disabled={guardando}>{guardando ? <Loader2 className="h-5 w-5 animate-spin" /> : 'Guardar parámetros'}</button>
    </div>
  );
}
