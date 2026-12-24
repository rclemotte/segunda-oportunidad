'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Aviso } from '@/components/ui/Aviso';
import { parseGs } from '@/lib/format';
import { diaPy, type CuponFila } from '@/lib/multiplica';
import { Interruptor, Segmentos, useAccion } from '@/components/multiplica/Controles';
import { CAMPO_FECHA, DOS_CAMPOS } from '@/components/multiplica/Piezas';
import { crearCuponTienda, editarCuponTienda } from '../../actions';

const miles = (x: string) => (parseGs(x) ? parseGs(x).toLocaleString('es-PY').replace(/,/g, '.') : '');
const cifras = (x: string, max: number) => x.replace(/\D/g, '').slice(0, max);
const texto = (n: number | null | undefined) => (n ? String(Number(n)) : '');

/** Cupón de la tienda (0036, 0047): crear uno nuevo o editar uno que ya existe. Lo paga la tienda y vale solo para sus prendas. */
export function FormCupon({ editar }: { editar?: CuponFila }) {
  const [codigo, setCodigo] = useState(editar?.codigo ?? '');
  const [tipo, setTipo] = useState<'pct' | 'monto'>(editar?.tipo ?? 'pct');
  const [valor, setValor] = useState(editar ? texto(editar.valor) : '10');
  const [minimo, setMinimo] = useState(texto(editar?.minimo_gs));
  const [hasta, setHasta] = useState(diaPy(editar?.hasta));
  const [usos, setUsos] = useState(texto(editar?.usos_max));
  const [soloClub, setSoloClub] = useState(editar?.solo_club ?? false);
  const [modo, setModo] = useState<'codigo' | 'proxima'>(editar?.plantilla ? 'proxima' : 'codigo');
  const [para, setPara] = useState(editar?.para ?? 'todos');
  const [comprasMin, setComprasMin] = useState(texto(editar?.compras_min) || '1');
  const [dias, setDias] = useState(texto(editar?.dias_validez) || '30');
  const [emitirDesde, setEmitirDesde] = useState(texto(editar?.emitir_desde_gs));
  const a = useAccion();

  const guardar = () => {
    const datos = {
      codigo,
      tipo,
      valor: Number(valor) || 0,
      minimoGs: parseGs(minimo),
      hasta,
      usosMax: Number(usos) || 0,
      soloClub,
      para,
      comprasMin: Number(comprasMin) || 1,
      proxima: modo === 'proxima',
      diasValidez: Number(dias) || 30,
      emitirDesdeGs: parseGs(emitirDesde),
    };
    a.correr(
      () => (editar ? editarCuponTienda(editar.id, datos) : crearCuponTienda(datos)),
      editar ? 'Guardamos los cambios.' : modo === 'proxima' ? 'Listo: desde ahora cada pedido entregado regala un cupón para volver a comprarte.' : `Cupón ${codigo} creado. Compartilo con tus clientas.`,
    );
  };

  return (
    <section className="tarjeta space-y-4 p-4 md:p-5">
      {!editar && (
        <Segmentos etiqueta="Tipo de cupón" valor={modo} onCambio={setModo} opciones={[{ id: 'codigo', nombre: 'Código para compartir' }, { id: 'proxima', nombre: 'Para la próxima compra' }]} />
      )}
      <p className="text-[13.5px] leading-snug text-carbon-500">
        {modo === 'codigo'
          ? 'Un código para tus redes o tus clientas. Vale solo para tus prendas, una vez por persona, y lo pagás vos.'
          : 'Cada vez que se entrega un pedido tuyo, la compradora recibe un cupón personal para volver a comprarte (le llega un aviso). Lo pagás vos.'}
      </p>
      {modo === 'codigo' ? (
        <>
          <label className="block">
            <span className="etiqueta-campo">Código</span>
            <input
              className="campo font-bold uppercase tracking-wide disabled:bg-violeta-50 disabled:text-carbon-500"
              value={codigo}
              disabled={!!editar}
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              onChange={(e) => setCodigo(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 30))}
              placeholder="MARI10"
            />
            {editar && <span className="mt-1 block text-[12.5px] text-carbon-500">El código no se cambia porque ya lo pudiste compartir.</span>}
          </label>
          <label className="block">
            <span className="etiqueta-campo">Para quién</span>
            <select className="campo" value={para} onChange={(e) => setPara(e.target.value as typeof para)}>
              <option value="todos">Cualquier compradora</option>
              <option value="primera_tienda">Primera compra en tu tienda</option>
              <option value="recurrentes">Clientas que ya te compraron</option>
            </select>
          </label>
          {para === 'recurrentes' && (
            <label className="block">
              <span className="etiqueta-campo">Compras recibidas (mínimo)</span>
              <input className="campo" inputMode="numeric" value={comprasMin} onChange={(e) => setComprasMin(cifras(e.target.value, 2))} />
            </label>
          )}
        </>
      ) : (
        <div className={DOS_CAMPOS}>
          <label className="block min-w-0">
            <span className="etiqueta-campo">Vale por (días)</span>
            <input className="campo" inputMode="numeric" value={dias} onChange={(e) => setDias(cifras(e.target.value, 3))} />
          </label>
          <label className="block min-w-0">
            <span className="etiqueta-campo">En pedidos desde</span>
            <input className="campo" inputMode="numeric" value={miles(emitirDesde)} onChange={(e) => setEmitirDesde(e.target.value)} placeholder="Gs. 0 (opcional)" />
          </label>
        </div>
      )}
      <div className={DOS_CAMPOS}>
        <label className="block min-w-0">
          <span className="etiqueta-campo">Tipo</span>
          <select className="campo" value={tipo} onChange={(e) => setTipo(e.target.value as 'pct' | 'monto')}>
            <option value="pct">Porcentaje</option>
            <option value="monto">Monto fijo</option>
          </select>
        </label>
        <label className="block min-w-0">
          <span className="etiqueta-campo">{tipo === 'pct' ? 'Descuento (%)' : 'Descuento (Gs.)'}</span>
          <input className="campo" inputMode="numeric" value={tipo === 'pct' ? valor : miles(valor)} onChange={(e) => setValor(tipo === 'pct' ? cifras(e.target.value, 2) : String(parseGs(e.target.value)))} />
        </label>
        <label className="block min-w-0">
          <span className="etiqueta-campo">Compra mínima</span>
          <input className="campo" inputMode="numeric" value={miles(minimo)} onChange={(e) => setMinimo(e.target.value)} placeholder="Gs. 0 (opcional)" />
        </label>
        <label className="block min-w-0">
          <span className="etiqueta-campo">{modo === 'proxima' ? 'Regalar hasta (opcional)' : 'Vence (opcional)'}</span>
          <input type="date" className={CAMPO_FECHA} value={hasta} onChange={(e) => setHasta(e.target.value)} />
        </label>
        {modo === 'codigo' && (
          <label className="block min-w-0">
            <span className="etiqueta-campo">Usos máximos (opcional)</span>
            <input className="campo" inputMode="numeric" value={usos} onChange={(e) => setUsos(cifras(e.target.value, 5))} placeholder="Sin límite" />
          </label>
        )}
      </div>
      <Interruptor titulo="Solo socios del Club" valor={soloClub} onCambio={setSoloClub} />
      {a.error && <Aviso tipo="error">{a.error}</Aviso>}
      {a.ok && <Aviso tipo="ok">{a.ok}</Aviso>}
      <button type="button" className="btn-primario w-full" disabled={a.pendiente || (modo === 'codigo' && codigo.length < 3)} onClick={guardar}>
        {a.pendiente && <Loader2 className="h-5 w-5 animate-spin" aria-hidden />} {editar ? 'Guardar cambios' : 'Crear cupón'}
      </button>
      {editar && <Link href="/vender/multiplica/cupones" className="flex h-11 items-center justify-center text-[14px] font-bold text-violeta">Crear uno nuevo</Link>}
    </section>
  );
}
