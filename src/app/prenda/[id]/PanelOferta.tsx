'use client';

import Link from 'next/link';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { BadgePercent, Clock, PartyPopper, ShoppingBag } from 'lucide-react';
import { useTienda } from '@/components/TiendaProvider';
import { gs, parseGs } from '@/lib/format';
import { MAX_OFERTAS_POR_PRENDA, estadoOferta, minimoOferta, tiempoRestante, type Oferta } from '@/lib/ofertas';
import type { ItemCarrito } from '@/lib/tipos';
import { cancelarOferta, hacerOferta } from '@/app/ofertas/actions';

export function PanelOferta({
  prenda,
  ultima,
  hechas,
  logueado,
}: {
  prenda: ItemCarrito;
  /** La oferta más reciente del usuario por esta prenda */
  ultima: Oferta | null;
  /** Cuántas ofertas ya hizo por esta prenda */
  hechas: number;
  logueado: boolean;
}) {
  const [abierto, setAbierto] = useState(false);
  const [monto, setMonto] = useState('');
  const [mensaje, setMensaje] = useState('');
  const [error, setError] = useState('');
  const [enviando, start] = useTransition();
  const router = useRouter();
  const { agregar, quitar } = useTienda();

  const minimo = minimoOferta(prenda.precio_gs);
  const estado = ultima ? estadoOferta(ultima) : null;

  if (!logueado) {
    return (
      <Link href={`/ingresar?next=${encodeURIComponent(`/prenda/${prenda.id}`)}`} className="btn-secundario w-full">
        <BadgePercent className="h-5 w-5" /> Ingresá para hacer una oferta
      </Link>
    );
  }

  if (ultima && estado === 'aceptada') {
    return (
      <div className="rounded-2xl bg-ok-bg p-4 text-ok">
        <p className="flex items-center gap-2 font-extrabold">
          <PartyPopper className="h-5 w-5" /> ¡El vendedor aceptó tu oferta!
        </p>
        <p className="mt-1 text-[13px] text-carbon">
          Comprala a <b>{gs(ultima.monto_gs)}</b> (en vez de {gs(ultima.precio_publicado_gs)}). Tenés <b>{tiempoRestante(ultima.vence_en)}</b>; si otra persona la compra antes, se pierde.
        </p>
        <button
          className="btn-primario mt-3 w-full"
          onClick={() => {
            quitar(prenda.id);
            agregar({ ...prenda, precio_gs: ultima.monto_gs });
            router.push('/carrito');
          }}
        >
          <ShoppingBag className="h-5 w-5" /> Comprar a {gs(ultima.monto_gs)}
        </button>
      </div>
    );
  }

  if (ultima && estado === 'pendiente') {
    return (
      <div className="rounded-2xl bg-alerta-bg p-4 text-alerta">
        <p className="flex items-center gap-2 font-extrabold">
          <Clock className="h-5 w-5" /> Ofertaste {gs(ultima.monto_gs)}
        </p>
        <p className="mt-1 text-[13px] text-carbon">
          Esperando la respuesta del vendedor (tiene {tiempoRestante(ultima.vence_en)}). Te avisamos acá y en{' '}
          <Link href="/cuenta/ofertas" className="font-bold underline">Mis ofertas</Link>.
        </p>
        {error && <p className="mt-2 text-[13px] font-bold text-error">{error}</p>}
        <button
          disabled={enviando}
          className="mt-2 text-[13px] font-bold text-carbon-500 underline"
          onClick={() =>
            start(async () => {
              const r = await cancelarOferta(ultima.id);
              if (r.error) setError(r.error);
              router.refresh();
            })
          }
        >
          Retirar oferta
        </button>
      </div>
    );
  }

  const puedeOfertar = hechas < MAX_OFERTAS_POR_PRENDA;

  return (
    <div className="space-y-2">
      {ultima && estado === 'rechazada' && (
        <p className="rounded-2xl bg-error-bg px-4 py-3 text-[13px] text-error">
          El vendedor no aceptó tu oferta de {gs(ultima.monto_gs)}
          {ultima.motivo_rechazo ? `: “${ultima.motivo_rechazo}”` : '.'}
          {puedeOfertar ? ' Podés probar con otro monto.' : ''}
        </p>
      )}
      {ultima && estado === 'vencida' && (
        <p className="rounded-2xl bg-carbon/5 px-4 py-3 text-[13px] text-carbon-500">Tu oferta de {gs(ultima.monto_gs)} venció.</p>
      )}

      {!puedeOfertar ? (
        <p className="text-center text-[12px] text-carbon-500">Ya hiciste {MAX_OFERTAS_POR_PRENDA} ofertas por esta prenda.</p>
      ) : !abierto ? (
        <button className="btn-secundario w-full" onClick={() => setAbierto(true)}>
          <BadgePercent className="h-5 w-5" /> Hacer una oferta
        </button>
      ) : (
        <form
          className="tarjeta space-y-3 p-4"
          onSubmit={(e) => {
            e.preventDefault();
            setError('');
            const valor = parseGs(monto);
            if (valor >= prenda.precio_gs) return setError('La oferta tiene que ser menor al precio publicado.');
            if (valor < minimo) return setError(`La oferta mínima es ${gs(minimo)}.`);
            start(async () => {
              const r = await hacerOferta(prenda.id, valor, mensaje);
              if (r.error) return setError(r.error);
              setAbierto(false);
              router.refresh();
            });
          }}
        >
          <div>
            <label className="etiqueta-campo" htmlFor="monto-oferta">¿Cuánto ofrecés?</label>
            <input
              id="monto-oferta"
              inputMode="numeric"
              autoFocus
              className="campo"
              placeholder={`Entre ${gs(minimo)} y ${gs(prenda.precio_gs - 1000 >= minimo ? prenda.precio_gs - 1000 : minimo)}`}
              value={monto}
              onChange={(e) => {
                const n = parseGs(e.target.value);
                setMonto(n ? n.toLocaleString('es-PY').replace(/,/g, '.') : '');
              }}
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {[0.9, 0.8, 0.7].map((f) => {
                const v = Math.max(minimo, Math.round((prenda.precio_gs * f) / 1000) * 1000);
                return (
                  <button
                    type="button"
                    key={f}
                    className="rounded-full bg-lavanda px-3 py-1.5 text-[12px] font-bold text-violeta"
                    onClick={() => setMonto(v.toLocaleString('es-PY').replace(/,/g, '.'))}
                  >
                    {gs(v)}
                  </button>
                );
              })}
            </div>
          </div>
          <div>
            <label className="etiqueta-campo" htmlFor="mensaje-oferta">Mensaje para el vendedor (opcional)</label>
            <input
              id="mensaje-oferta"
              className="campo"
              maxLength={200}
              placeholder="Ej.: ¿me la dejás en este precio?"
              value={mensaje}
              onChange={(e) => setMensaje(e.target.value)}
            />
          </div>
          {error && <p className="text-[13px] font-bold text-error">{error}</p>}
          <p className="text-[12px] text-carbon-500">
            El vendedor tiene 48 horas para responder. Si acepta, tenés 24 horas para comprarla a ese precio. Mientras tanto la prenda sigue a la venta.
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className="btn-secundario" onClick={() => setAbierto(false)}>
              Cancelar
            </button>
            <button className="btn-primario" disabled={enviando}>
              {enviando ? 'Enviando…' : 'Enviar oferta'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
