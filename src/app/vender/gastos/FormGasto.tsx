'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Check, Loader2 } from 'lucide-react';
import { CATEGORIAS_GASTO, REPETICIONES } from '@/lib/gastos';
import { hoyPy, MEDIOS_PAGO } from '@/lib/ventaLocal';
import { Aviso } from '@/components/ui/Aviso';
import { CampoGs } from '@/components/ui/CampoGs';
import { Chips } from '@/components/ui/Selectores';
import { ICONO_GASTO } from '@/components/vendedor/IconoGasto';
import { SalioDeCaja } from '@/components/vendedor/Pagos';
import { editarGasto, registrarGasto, type DatosGasto } from './actions';
import { Comprobante } from './Comprobante';

/** Los sueldos se cargan desde Empleados */
const CATEGORIAS = CATEGORIAS_GASTO.filter((c) => c.v !== 'sueldos');
export type GastoEditable = Pick<DatosGasto, 'concepto' | 'monto' | 'fecha' | 'vence' | 'comprobante' | 'nota'>;

/** Alta, o edición si viene `editar` (la categoría y los pagos no se cambian ahí) */
export function FormGasto({ usuarioId, cajaAbierta = false, conceptos = [], editar }: { usuarioId: string; cajaAbierta?: boolean; conceptos?: string[]; editar?: { id: string; datos: GastoEditable; listo: () => void } }) {
  const router = useRouter();
  const [d, setD] = useState<GastoEditable>(() => editar?.datos ?? { concepto: '', monto: 0, fecha: hoyPy(), vence: hoyPy(7), comprobante: null, nota: '' });
  const [categoria, setCategoria] = useState('');
  const [pagado, setPagado] = useState('si');
  const [medio, setMedio] = useState('efectivo');
  const [deCaja, setDeCaja] = useState(cajaAbierta);
  const [repite, setRepite] = useState('');
  const [error, setError] = useState('');
  const [pendiente, start] = useTransition();
  const poner = (c: Partial<GastoEditable>) => setD((x) => ({ ...x, ...c }));
  const conVencimiento = !!editar || pagado === 'no';

  const elegirCategoria = (v: string) => {
    // El nombre se propone solo, salvo que ya hayan escrito otro
    const anterior = CATEGORIAS.find((c) => c.v === categoria)?.label ?? '';
    setCategoria(v);
    if (!d.concepto || d.concepto === anterior) poner({ concepto: v === 'otros' ? '' : CATEGORIAS.find((c) => c.v === v)!.label });
  };

  const guardar = () =>
    start(async () => {
      setError('');
      if (!editar && !categoria) return setError('Elegí qué tipo de gasto es.');
      if (!d.concepto.trim()) return setError('Escribí el nombre del gasto.');
      if (!d.monto) return setError('Escribí el monto.');
      const r = editar
        ? await editarGasto(editar.id, d)
        : await registrarGasto({
            ...d, categoria, vence: pagado === 'no' ? d.vence : d.fecha, pago: pagado === 'si' ? d.monto : 0, medio,
            deCaja: deCaja && cajaAbierta && medio === 'efectivo', cadaMeses: repite ? Number(repite) : null,
          });
      if (r.error) return setError(r.error);
      if (editar) editar.listo();
      else router.replace('/vender/gastos');
      router.refresh();
    });

  return (
    <div className="space-y-4">
      {!editar && (
        <div role="group" aria-label="Tipo de gasto" className="grid grid-cols-3 gap-2">
          {CATEGORIAS.map((c) => {
            const Icono = ICONO_GASTO[c.v];
            const activa = categoria === c.v;
            return (
              <button key={c.v} type="button" aria-pressed={activa} onClick={() => elegirCategoria(c.v)} className={`flex h-[76px] min-w-0 flex-col items-center justify-center gap-1 rounded-2xl border px-1 text-center text-[11.5px] font-bold leading-tight ${activa ? 'border-violeta bg-degrade-violeta text-white shadow-flotante' : 'border-violeta-200 bg-white text-tinta'}`}>
                <Icono className={`h-6 w-6 shrink-0 ${activa ? '' : 'text-violeta'}`} strokeWidth={1.9} aria-hidden /> {c.label}
              </button>
            );
          })}
        </div>
      )}
      <label className="block"><span className="etiqueta-campo">Nombre del gasto</span><input className="campo text-[16px]" value={d.concepto} maxLength={80} list="conceptos" onChange={(e) => poner({ concepto: e.target.value })} placeholder="Ej. Alquiler del local" /></label>
      <datalist id="conceptos">{conceptos.map((c) => <option key={c} value={c} />)}</datalist>
      <label className="block"><span className="etiqueta-campo">Monto (Gs.)</span><CampoGs valor={d.monto} cambiar={(monto) => poner({ monto })} className="campo text-[20px] font-extrabold" /></label>
      {!editar && <div><span className="etiqueta-campo -mb-1">¿Ya lo pagaste?</span><Chips etiqueta="Ya lo pagaste" opciones={[{ v: 'si', label: 'Sí' }, { v: 'no', label: 'Todavía no' }]} valor={pagado} elegir={setPagado} /></div>}
      <div className={conVencimiento ? 'grid grid-cols-2 gap-2' : ''}>
        <label className="block min-w-0"><span className="etiqueta-campo">Fecha del gasto</span><input type="date" className="campo min-w-0 px-3 text-[16px]" value={d.fecha} onChange={(e) => poner({ fecha: e.target.value })} /></label>
        {conVencimiento && <label className="block min-w-0"><span className="etiqueta-campo">Vence</span><input type="date" className="campo min-w-0 px-3 text-[16px]" value={d.vence} onChange={(e) => poner({ vence: e.target.value })} /></label>}
      </div>
      {!editar && pagado === 'si' && (
        <div>
          <span className="etiqueta-campo -mb-1">Cómo pagaste</span>
          <Chips etiqueta="Cómo pagaste" opciones={MEDIOS_PAGO} valor={medio} elegir={setMedio} />
          {medio === 'efectivo' && cajaAbierta && <div className="mt-2"><SalioDeCaja valor={deCaja} cambiar={setDeCaja} /></div>}
        </div>
      )}
      {!editar && (
        <div>
          <span className="etiqueta-campo -mb-1">¿Se repite?</span>
          <Chips etiqueta="Se repite" opciones={[{ v: '', label: 'No' }, ...REPETICIONES]} valor={repite} elegir={setRepite} />
          {repite && <p className="mt-2 text-[12px] text-carbon-500">Lo cargamos solo 7 días antes de cada vencimiento. Si cambia el monto, lo corregís y listo.</p>}
        </div>
      )}
      <Comprobante usuarioId={usuarioId} ruta={d.comprobante} cambiar={(comprobante) => poner({ comprobante })} />
      <label className="block"><span className="etiqueta-campo">Nota (opcional)</span><input className="campo text-[16px]" value={d.nota} maxLength={300} onChange={(e) => poner({ nota: e.target.value })} /></label>
      {error && <Aviso tipo="error">{error}</Aviso>}
      <button type="button" onClick={guardar} disabled={pendiente} className="btn w-full bg-lima text-violeta-800 hover:bg-lima-600">{pendiente ? <Loader2 className="h-5 w-5 animate-spin" /> : <Check className="h-5 w-5" strokeWidth={3} />} {editar ? 'Guardar cambios' : 'Registrar gasto'}</button>
    </div>
  );
}
