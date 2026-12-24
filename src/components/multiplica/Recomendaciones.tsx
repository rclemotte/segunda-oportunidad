'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Layers, Loader2, ShoppingCart, Target, X, type LucideIcon } from 'lucide-react';
import { Aviso } from '@/components/ui/Aviso';
import { gs } from '@/lib/format';
import { urlFoto } from '@/lib/storage';
import { LIQUIDAR } from '@/lib/multiplica';
import { crearCampana } from '@/app/vender/actions';
import { Hoja, useAccion } from './Controles';

export type PrendaLiquidar = { id: string; titulo: string; precio: number; foto: string | null };
type Datos = {
  liquidar: PrendaLiquidar[];
  carritos: { carritos: number; prendas: number; valor: number } | null;
  /** Tiene varias prendas y todavía no cargó el descuento por cantidad */
  sugerirCantidad: boolean;
};

const DIAS_OCULTA = 7;
const LIMA = 'btn min-h-11 h-auto w-full bg-lima px-4 py-2.5 text-[14px] font-extrabold leading-tight text-tinta hover:bg-lima-600 sm:w-auto';

/** Sugerencias que salen de los datos de la tienda. Las cerradas vuelven a los 7 días si siguen valiendo. */
export function Recomendaciones({ liquidar, carritos, sugerirCantidad }: Datos) {
  const [ocultas, setOcultas] = useState<string[] | null>(null);
  const [confirmar, setConfirmar] = useState(false);
  const a = useAccion();

  useEffect(() => {
    const vigente = (id: string) => {
      try {
        return Number(localStorage.getItem(`so-multiplica-oculta-${id}`)) > Date.now();
      } catch {
        return false;
      }
    };
    setOcultas(['liquidar', 'carritos', 'cantidad'].filter(vigente));
  }, []);
  const ocultar = (id: string) => {
    setOcultas((x) => [...(x ?? []), id]);
    try {
      localStorage.setItem(`so-multiplica-oculta-${id}`, String(Date.now() + DIAS_OCULTA * 86400_000));
    } catch {
      // sin almacenamiento: se oculta hasta recargar
    }
  };

  const n = liquidar.length;
  const ver = {
    liquidar: n > 0 && !ocultas?.includes('liquidar'),
    carritos: !!carritos && !ocultas?.includes('carritos'),
    cantidad: sugerirCantidad && !ocultas?.includes('cantidad'),
  };
  const cuantas = Object.values(ver).filter(Boolean).length;
  // Hasta leer el celular no se sabe cuáles cerró: así no aparecen y desaparecen
  if (!ocultas || (!cuantas && !a.ok)) return null;

  return (
    <section className="mt-7" aria-labelledby="recomendaciones">
      <h2 id="recomendaciones" className="mb-3 flex items-center gap-2 text-[clamp(18px,5vw,22px)] font-extrabold tracking-tight text-tinta">
        Recomendaciones
        {cuantas > 0 && (
          <span className="grid h-5 min-w-5 place-items-center rounded-full bg-insignia px-1.5 text-[11.5px] font-extrabold leading-none tracking-normal text-white">
            {cuantas}<span className="sr-only"> para ver</span>
          </span>
        )}
      </h2>
      <div className="space-y-3">
        {a.ok && <Aviso tipo="ok">{a.ok}</Aviso>}
        {ver.liquidar && (
          <Sugerencia
            icono={Target}
            titulo="Liquidá lo que no se mueve"
            onCerrar={() => ocultar('liquidar')}
            boton={<button type="button" className={LIMA} onClick={() => setConfirmar(true)}>Crear liquidación del {LIQUIDAR.pct}%</button>}
          >
            Tenés {n === 1 ? '1 prenda publicada' : `${n} prendas publicadas`} hace más de {LIQUIDAR.dias} días sin venderse. ¿Querés crear una liquidación del {LIQUIDAR.pct}%?
            <span className="mt-2.5 grid max-w-[290px] grid-cols-5 gap-1.5">
              {liquidar.slice(0, 4).map((p) => <img key={p.id} src={urlFoto(p.foto)} alt={p.titulo} loading="lazy" className="aspect-square w-full rounded-xl bg-white object-cover" />)}
              {n > 4 && <span className="grid aspect-square w-full place-items-center rounded-xl bg-white/70 text-[14px] font-extrabold text-violeta">+{n - 4}</span>}
            </span>
          </Sugerencia>
        )}
        {ver.carritos && carritos && (
          <Sugerencia
            icono={ShoppingCart}
            titulo="Te dejaron prendas en el carrito"
            onCerrar={() => ocultar('carritos')}
            boton={
              <>
                <Link href="/vender/multiplica/cupones" className={LIMA}>Crear cupón</Link>
                <Link href="/vender/multiplica/ofertas" className="btn-secundario h-11 w-full px-4 text-[14px] sm:w-auto">Crear oferta flash</Link>
              </>
            }
          >
            {carritos.carritos === 1 ? '1 comprador dejó' : `${carritos.carritos} compradores dejaron`} {carritos.prendas === 1 ? '1 prenda tuya' : `${carritos.prendas} prendas tuyas`} en el carrito ({gs(carritos.valor)}). Una oferta flash o un cupón puede ayudarlos a decidirse.
          </Sugerencia>
        )}
        {ver.cantidad && (
          <Sugerencia
            icono={Layers}
            titulo="Vendé más en cada compra"
            onCerrar={() => ocultar('cantidad')}
            boton={<Link href="/vender/multiplica/cantidad" className={LIMA}>Configurar descuento</Link>}
          >
            Tenés varias prendas a la venta y todavía no ofrecés descuento por llevar más de una.
          </Sugerencia>
        )}
      </div>

      {confirmar && (
        <Hoja titulo={`Liquidación del ${LIQUIDAR.pct}%`} onCerrar={() => setConfirmar(false)}>
          <p className="text-[13.5px] leading-snug text-carbon-500">
            {n === 1 ? 'Esta prenda baja' : 'Estas prendas bajan'} de precio apenas la crees. El descuento lo pagás vos y queda hasta que la pauses o la elimines.
          </p>
          <ul className="my-3 max-h-[38dvh] divide-y divide-violeta-100 overflow-y-auto rounded-2xl border border-violeta-100 px-3">
            {liquidar.map((p) => (
              <li key={p.id} className="flex items-center gap-3 py-2">
                <img src={urlFoto(p.foto)} alt="" loading="lazy" className="h-11 w-11 shrink-0 rounded-lg bg-lavanda object-cover" />
                <span className="min-w-0 flex-1 truncate text-[13.5px] font-semibold">{p.titulo}</span>
                <span className="shrink-0 text-right text-[12px] leading-tight text-carbon-500">
                  <s>{gs(p.precio)}</s>
                  <b className="block text-[13.5px] text-violeta">{gs(Math.round((p.precio * (100 - LIQUIDAR.pct)) / 100))}</b>
                </span>
              </li>
            ))}
          </ul>
          {a.error && <div className="mb-3"><Aviso tipo="error">{a.error}</Aviso></div>}
          <button
            type="button"
            className="btn w-full bg-lima font-extrabold text-tinta hover:bg-lima-600"
            disabled={a.pendiente}
            onClick={() =>
              a.correr(
                () => crearCampana({ tipo: 'liquidacion', nombre: '', pct: LIQUIDAR.pct, desde: '', hasta: '', diasMin: LIQUIDAR.dias, prendas: liquidar.map((p) => p.id) }),
                'Listo: la liquidación ya está activa. La ves en «Mis promociones».',
                () => setConfirmar(false),
              )
            }
          >
            {a.pendiente && <Loader2 className="h-5 w-5 animate-spin" aria-hidden />} Crear liquidación
          </button>
          <Link href={`/vender/multiplica/ofertas?tipo=liquidacion&dias=${LIQUIDAR.dias}&pct=${LIQUIDAR.pct}`} className="mt-1 flex h-11 items-center justify-center text-[14px] font-bold text-violeta">Cambiar el % o las prendas</Link>
        </Hoja>
      )}
    </section>
  );
}

function Sugerencia({ icono: Icono, titulo, onCerrar, boton, children }: { icono: LucideIcon; titulo: string; onCerrar: () => void; boton: React.ReactNode; children: React.ReactNode }) {
  return (
    <article className="rounded-tarjeta border border-violeta-200/70 bg-degrade-lila p-3.5">
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white text-violeta shadow-tarjeta">
          <Icono className="h-5 w-5" strokeWidth={1.9} aria-hidden />
        </span>
        <div className="min-w-0 flex-1 pt-0.5">
          <h3 className="text-[15.5px] font-extrabold leading-tight text-tinta">{titulo}</h3>
          <p className="mt-1 text-[13.5px] leading-snug text-carbon-500">{children}</p>
        </div>
        <button type="button" onClick={onCerrar} aria-label={`Ocultar: ${titulo}`} className="-mr-2 -mt-2 grid h-11 w-11 shrink-0 place-items-center rounded-full text-violeta-700 hover:bg-white/60">
          <X className="h-5 w-5" aria-hidden />
        </button>
      </div>
      <div className="mt-3 flex flex-wrap gap-2 sm:pl-[52px]">{boton}</div>
    </article>
  );
}
