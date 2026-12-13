'use client';

import { useEffect, useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, Lock } from 'lucide-react';
import { fecha, gs } from '@/lib/format';
import { DEPARTAMENTOS } from '@/lib/catalogo';
import { MODALIDADES_COMPRA, nombreLogistica, textoRegla, type CotizacionPedido, type LotePublico } from '@/lib/lotes';
import { Aviso } from '@/components/ui/Aviso';
import { ProgresoColectiva } from '@/components/lotes/ProgresoColectiva';
import { comprarLote, cotizarLote } from '../actions';

export function Comprar({ lote, inicial }: { lote: LotePublico; inicial: { nombre: string; telefono: string; ciudad: string; departamento: string } }) {
  const router = useRouter();
  const [modalidad, setModalidad] = useState(lote.modalidades.includes('microlote') ? 'microlote' : lote.modalidades[0]);
  const [unidades, setUnidades] = useState(String(lote.compra_minima));
  const [paquete, setPaquete] = useState(lote.paquetes[0]?.id ?? '');
  const [paquetes, setPaquetes] = useState('1');
  const [sel, setSel] = useState<Record<string, number>>({});
  const [envio, setEnvio] = useState(lote.logistica[0] ?? '');
  const [q, setQ] = useState<CotizacionPedido | null>(null);
  const [errorQ, setErrorQ] = useState('');
  const [calculando, setCalculando] = useState(false);
  const [ent, setEnt] = useState({ nombre: inicial.nombre, ci: '', telefono: inicial.telefono, ciudad: inicial.ciudad, departamento: inicial.departamento || 'Central', direccion: '', referencia: '' });
  const [error, setError] = useState('');
  const [pendiente, start] = useTransition();

  const datos = useMemo(() => {
    if (modalidad === 'microlote' || modalidad === 'colectiva') return { unidades: Number(unidades) || 0 };
    if (modalidad === 'surtido') return { paquete, paquetes: Number(paquetes) || 0 };
    if (modalidad === 'elegir') return { seleccion: Object.entries(sel).filter(([, c]) => c > 0).map(([item, cantidad]) => ({ item, cantidad })) };
    return {};
  }, [modalidad, unidades, paquete, paquetes, sel]);
  const clave = JSON.stringify([modalidad, datos, envio]);

  useEffect(() => {
    let vigente = true;
    setCalculando(true);
    const t = setTimeout(async () => {
      const r = await cotizarLote(lote.id, { modalidad, datos, envio });
      if (!vigente) return;
      setCalculando(false);
      setQ(r.q ?? null);
      setErrorQ(r.error ?? '');
    }, 450);
    return () => { vigente = false; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clave]);

  const col = lote.colectiva;
  const anotarse = modalidad === 'colectiva' && col?.estado === 'abierta';
  const elegidas = Object.values(sel).reduce((a, b) => a + (b || 0), 0);
  const set = (k: keyof typeof ent) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setEnt({ ...ent, [k]: e.target.value });

  function comprar() {
    setError('');
    start(async () => {
      const r = await comprarLote(lote.id, { modalidad, datos, envio }, ent);
      if (r.error) return setError(r.error);
      router.push(`/mayoristas/lotes/pedidos?nuevo=${r.id}`);
    });
  }

  return (
    <div className="space-y-4">
      <section className="tarjeta space-y-4 p-5 text-sm">
        <h2 className="text-lg font-extrabold text-violeta">¿Cómo querés comprar?</h2>
        <div className="grid gap-2 sm:grid-cols-2">
          {lote.modalidades.map((m) => (
            <button key={m} type="button" onClick={() => setModalidad(m)} className={`rounded-2xl border-2 p-3 text-left ${modalidad === m ? 'border-violeta bg-lavanda' : 'border-carbon/10'}`}>
              <b className="text-violeta">{MODALIDADES_COMPRA[m]?.nombre}</b>
              <span className="block text-[12px] text-carbon-500">{MODALIDADES_COMPRA[m]?.ayuda}</span>
            </button>
          ))}
        </div>

        {modalidad === 'completo' && <p>Te llevás las <b>{lote.disponibles.toLocaleString('es-PY')}</b> unidades disponibles.</p>}
        {modalidad === 'colectiva' && col && (
          <div className="space-y-3">
            <ProgresoColectiva c={col} compacto />
            <Aviso tipo="info">
              {col.estado === 'abierta' ? (
                <>
                  Te anotás <b>sin pagar</b> y tus unidades quedan apartadas. Si entre todos llegamos a <b>{col.objetivo.toLocaleString('es-PY')} unidades</b>
                  {col.cierre ? <> antes del <b>{fecha(col.cierre)}</b></> : null}, te avisamos y tenés <b>{col.horas_pago} horas</b> para pagar.
                  Si no se llega, no pagás nada.
                </>
              ) : col.estado === 'pago' ? (
                <>¡Ya se llegó al objetivo! Si te sumás ahora, tenés <b>{col.horas_pago} horas</b> para pagar. La compra se confirma cuando lo pagado llega al objetivo; si no, te devolvemos el dinero.</>
              ) : (
                <>La compra colectiva ya se confirmó: todavía podés sumarte al mismo precio por volumen mientras queden unidades.</>
              )}
            </Aviso>
          </div>
        )}
        {(modalidad === 'microlote' || modalidad === 'colectiva') && (
          <label className="block max-w-xs">
            <span className="etiqueta-campo">Unidades (mínimo {lote.compra_minima}{lote.maximo_comprador ? `, máximo ${lote.maximo_comprador}` : ''})</span>
            <input className="campo" inputMode="numeric" value={unidades} onChange={(e) => setUnidades(e.target.value.replace(/\D/g, ''))} />
          </label>
        )}
        {modalidad === 'surtido' && (
          <div className="space-y-2">
            {lote.paquetes.map((p) => (
              <label key={p.id} className={`flex cursor-pointer items-start gap-3 rounded-2xl border-2 p-3 ${paquete === p.id ? 'border-violeta' : 'border-carbon/10'}`}>
                <input type="radio" className="mt-1" checked={paquete === p.id} onChange={() => setPaquete(p.id)} disabled={p.disponibles < 1} />
                <span className="flex-1">
                  <b>{p.nombre}</b> · {p.unidades} prendas · <b className="text-violeta">{gs(p.precio_gs)}</b> el paquete
                  <span className="block text-[12px] text-carbon-500">{p.disponibles} paquetes disponibles</span>
                  {p.garantizado && <span className="block text-[13px]">Garantizado: {p.garantizado}</span>}
                  {p.composicion.length > 0 && (
                    <span className="block text-[12px] text-carbon-500">{p.composicion.map((c) => `${c.cantidad} × ${c.descripcion}`).join(' · ')}</span>
                  )}
                </span>
              </label>
            ))}
            <label className="block max-w-xs">
              <span className="etiqueta-campo">Cantidad de paquetes</span>
              <input className="campo" inputMode="numeric" value={paquetes} onChange={(e) => setPaquetes(e.target.value.replace(/\D/g, ''))} />
            </label>
          </div>
        )}
        {modalidad === 'elegir' && (
          <div className="space-y-2">
            {lote.reglas.length > 0 && (
              <Aviso tipo="info">
                Reglas del proveedor para tu pedido:
                <ul className="mt-1 list-inside list-disc">{lote.reglas.map((r, i) => <li key={i}>{textoRegla(r)}</li>)}</ul>
              </Aviso>
            )}
            <div className="max-h-[420px] overflow-auto rounded-2xl border border-carbon/10">
              <table className="w-full min-w-[560px]">
                <thead className="sticky top-0 bg-white text-left text-[12px] text-carbon-500">
                  <tr><th className="p-2">Marca</th><th className="p-2">Modelo</th><th className="p-2">Talle</th><th className="p-2">Color</th><th className="p-2 text-right">Disp.</th><th className="p-2 text-right">Querés</th></tr>
                </thead>
                <tbody className="divide-y divide-carbon/5">
                  {lote.items.map((i) => (
                    <tr key={i.id}>
                      <td className="p-2">{i.marca}</td><td className="p-2">{i.modelo}</td><td className="p-2">{i.talle}</td><td className="p-2">{i.color}</td>
                      <td className="p-2 text-right text-carbon-500">{i.disponible}</td>
                      <td className="p-1 text-right">
                        <input className="campo h-9 w-20 text-right" inputMode="numeric" placeholder="0" value={sel[i.id] || ''}
                          onChange={(e) => setSel({ ...sel, [i.id]: Math.min(i.disponible, Number(e.target.value.replace(/\D/g, ''))) })} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-[12px] text-carbon-500">Elegiste {elegidas} unidades (mínimo {lote.compra_minima}).</p>
          </div>
        )}

        <label className="block max-w-sm">
          <span className="etiqueta-campo">Envío</span>
          <select className="campo" value={envio} onChange={(e) => setEnvio(e.target.value)}>
            {lote.logistica.map((l) => <option key={l} value={l}>{nombreLogistica(l)}</option>)}
          </select>
        </label>
      </section>

      <section className="tarjeta space-y-3 p-5 text-sm">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-extrabold text-violeta">Tu pedido</h2>
          {calculando && <Loader2 className="h-4 w-4 animate-spin text-violeta" />}
        </div>
        {errorQ && <Aviso tipo="alerta">{errorQ}</Aviso>}
        {q && !errorQ && (
          <>
            <p className="font-bold">Lo que incluye ({q.armado.unidades} unidades{q.armado.peso_kg ? `, unos ${String(q.armado.peso_kg).replace('.', ',')} kg` : ''}):</p>
            <ul className="max-h-48 overflow-y-auto rounded-xl bg-fondo p-3 text-[13px]">
              {q.armado.lineas.map((l, i) => <li key={i}>{l.cantidad} × {l.descripcion}</li>)}
            </ul>
            <div className="space-y-1">
              <div className="flex justify-between"><span>Mercadería ({gs(q.cotizacion.por_unidad_gs)} por unidad)</span><b>{gs(q.cotizacion.total_gs)}</b></div>
              <div className="flex justify-between"><span>Envío</span><b>{q.envio_a_cotizar ? 'A cotizar' : gs(q.envio_gs)}</b></div>
              <div className="flex justify-between border-t border-carbon/10 pt-2 text-base"><span className="font-bold">Total</span><b className="text-violeta">{q.total_gs ? gs(q.total_gs) : `${gs(q.cotizacion.total_gs)} + envío`}</b></div>
            </div>
            {q.armado.unidades > 0 && (
              <a
                href={`/mayoristas/calculadora?cantidad=${q.armado.unidades}&precio=${q.cotizacion.por_unidad_gs}&transporte=${q.envio_gs ?? 0}`}
                target="_blank"
                rel="noopener"
                className="block text-sm font-bold text-violeta underline"
              >
                Calcular cuánto me podría quedar al revender este pedido
              </a>
            )}
            {anotarse && <Aviso tipo="ok">Hoy no pagás nada: este total lo pagás solo si la compra colectiva llega al objetivo.</Aviso>}
            {q.envio_a_cotizar && <Aviso tipo="info">Tu pedido pesa más de 5 kg o va por flete: reservamos las unidades, Logística cotiza el envío y recién ahí pagás.</Aviso>}
          </>
        )}
      </section>

      {lote.puede_comprar ? (
        <Aviso tipo="alerta"><Lock className="mr-1 inline h-4 w-4" />{lote.puede_comprar}</Aviso>
      ) : (
        <section className="tarjeta space-y-3 p-5 text-sm">
          <h2 className="text-lg font-extrabold text-violeta">¿A quién se lo enviamos?</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <label><span className="etiqueta-campo">Quién recibe</span><input className="campo" maxLength={80} value={ent.nombre} onChange={set('nombre')} /></label>
            <label><span className="etiqueta-campo">Cédula</span><input className="campo" maxLength={20} value={ent.ci} onChange={set('ci')} /></label>
            <label><span className="etiqueta-campo">Celular</span><input className="campo" maxLength={30} inputMode="tel" value={ent.telefono} onChange={set('telefono')} /></label>
            <label><span className="etiqueta-campo">Ciudad</span><input className="campo" maxLength={60} value={ent.ciudad} onChange={set('ciudad')} /></label>
            <label><span className="etiqueta-campo">Departamento</span>
              <select className="campo" value={ent.departamento} onChange={set('departamento')}>{DEPARTAMENTOS.map((d) => <option key={d}>{d}</option>)}</select>
            </label>
            {envio !== 'multienvios_sucursal' && <label><span className="etiqueta-campo">Dirección</span><input className="campo" maxLength={200} value={ent.direccion} onChange={set('direccion')} /></label>}
            <label className="sm:col-span-2"><span className="etiqueta-campo">Referencia {envio === 'multienvios_sucursal' ? '(sucursal donde retirás)' : ''}</span><input className="campo" maxLength={200} value={ent.referencia} onChange={set('referencia')} /></label>
          </div>
          {error && <Aviso tipo="error">{error}</Aviso>}
          <button className="btn-lima h-12 w-full sm:w-auto sm:px-8" disabled={pendiente || !q || !!errorQ || calculando} onClick={comprar}>
            {pendiente && <Loader2 className="h-5 w-5 animate-spin" />}{' '}
            {anotarse ? 'Anotarme sin pagar' : q?.envio_a_cotizar ? 'Reservar y pedir cotización del envío' : 'Reservar y pagar por transferencia'}
          </button>
          <p className="text-[12px] text-carbon-500">
            {anotarse
              ? 'Tus unidades quedan apartadas hasta que se cierre la compra colectiva. Podés bajarte mientras no haya que pagar.'
              : 'Las unidades quedan reservadas para vos mientras pagás. Si no se paga a tiempo, vuelven al lote.'}
          </p>
        </section>
      )}
    </div>
  );
}
