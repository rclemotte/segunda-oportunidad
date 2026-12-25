'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Boxes, ChevronDown, ChevronRight, ImageOff } from 'lucide-react';
import { gs } from '@/lib/format';
import { STOCK_BAJO } from '@/lib/inventario';
import { urlFoto } from '@/lib/storage';
import { Buscador } from '@/components/ui/Selectores';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { Vacio } from '@/components/ui/Vacio';
import { textoTalle } from '@/lib/catalogo';

export type ProductoInv = { id: string; titulo: string; talle: string; color: string; precio: number; stock: number; reservado: number; foto: string | null; estado: string; sku: string; codigo: string; modelo: string | null; reponer: boolean };

const FILTROS = [
  { v: '', label: 'Todos', pasa: () => true },
  { v: 'reponer', label: 'Para reponer', pasa: (p: ProductoInv) => p.reponer },
  { v: 'bajo', label: 'Stock bajo', pasa: (p: ProductoInv) => p.stock > 0 && p.stock <= STOCK_BAJO },
  { v: 'agotado', label: 'Agotados', pasa: (p: ProductoInv) => p.stock === 0 },
  { v: 'sin-publicar', label: 'Sin publicar', pasa: (p: ProductoInv) => !p.foto },
];
const TANDA = 40;

export function ListaInventario({ productos, filtroInicial = '' }: { productos: ProductoInv[]; filtroInicial?: string }) {
  const [q, setQ] = useState('');
  const [filtro, setFiltro] = useState(filtroInicial);
  const [abiertos, setAbiertos] = useState<string[]>([]);
  const [mostrar, setMostrar] = useState(TANDA);
  const grupos = useMemo(() => {
    const t = q.trim().toLowerCase();
    const pasa = FILTROS.find((f) => f.v === filtro)?.pasa ?? (() => true);
    const m = new Map<string, ProductoInv[]>();
    for (const p of productos) {
      if (!pasa(p) || (t && !`${p.titulo} ${p.sku} ${p.codigo} ${p.talle} ${p.color}`.toLowerCase().includes(t))) continue;
      const clave = p.modelo ?? p.id;
      m.set(clave, [...(m.get(clave) ?? []), p]);
    }
    return Array.from(m.entries());
  }, [productos, q, filtro]);

  return (
    <>
      <Buscador valor={q} cambiar={(v) => { setQ(v); setMostrar(TANDA); }} texto="Nombre, SKU o código de barras" />
      <div className="mt-2.5 flex flex-wrap gap-1.5" role="group" aria-label="Filtrar productos">
        {FILTROS.map((f) => {
          const n = productos.filter(f.pasa).length;
          if (f.v && f.v !== filtro && !n) return null;
          return <button key={f.v} type="button" aria-pressed={filtro === f.v} onClick={() => { setFiltro(f.v); setMostrar(TANDA); }} className={`chip h-10 px-3 text-[12.5px] ${filtro === f.v ? 'chip-activo' : ''}`}>{f.label} ({n})</button>;
        })}
      </div>
      {grupos.length ? (
        <ul className="tarjeta mt-3 divide-y divide-violeta-100 px-3">
          {grupos.slice(0, mostrar).map(([clave, ps]) => {
            const [p] = ps;
            if (ps.length === 1) return <li key={clave}><Link href={`/vender/inventario/${p.id}`} className="flex items-center gap-3 py-2.5"><Contenido p={p} detalle={variante(p)} stock={p.stock} reservado={p.reservado} /><ChevronRight className="h-4 w-4 shrink-0 text-violeta" aria-hidden /></Link></li>;
            const abierto = abiertos.includes(clave);
            return (
              <li key={clave}>
                <button type="button" aria-expanded={abierto} onClick={() => setAbiertos((a) => (abierto ? a.filter((x) => x !== clave) : [...a, clave]))} className="flex w-full items-center gap-3 py-2.5 text-left">
                  <Contenido p={ps.find((x) => x.foto) ?? p} detalle={`${ps.length} variantes · ${Array.from(new Set(ps.map((x) => x.talle))).join(', ')}`} stock={ps.reduce((s, x) => s + x.stock, 0)} reservado={ps.reduce((s, x) => s + x.reservado, 0)} />
                  <ChevronDown className={`h-4 w-4 shrink-0 text-violeta transition-transform ${abierto ? 'rotate-180' : ''}`} aria-hidden />
                </button>
                {abierto && (
                  <ul className="mb-2.5 divide-y divide-violeta-100 rounded-xl bg-violeta-50 px-3">
                    {ps.map((x) => (
                      <li key={x.id}>
                        <Link href={`/vender/inventario/${x.id}`} className="flex min-h-[44px] items-center gap-2 text-[13.5px]">
                          <span className="min-w-0 flex-1 truncate font-bold text-tinta">{variante(x)}</span>
                          <Stock n={x.stock} />
                          <ChevronRight className="h-4 w-4 shrink-0 text-violeta" aria-hidden />
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="mt-3"><Vacio icono={Boxes} titulo={productos.length ? 'Ningún producto coincide' : 'Todavía no cargaste productos'} accion={productos.length ? undefined : { href: '/vender/publicar', label: 'Cargar un producto' }} /></div>
      )}
      {grupos.length > mostrar && <button type="button" className="btn-secundario mt-3 w-full" onClick={() => setMostrar(mostrar + TANDA)}>Ver más ({grupos.length - mostrar})</button>}
    </>
  );
}

const variante = (p: ProductoInv) => `${textoTalle(p.talle)}${p.color ? ` · ${p.color}` : ''}`;

function Stock({ n }: { n: number }) {
  return <Etiqueta tono={n === 0 ? 'error' : n <= STOCK_BAJO ? 'alerta' : 'ok'}>{n === 0 ? 'Agotado' : `${n} unid.`}</Etiqueta>;
}

function Contenido({ p, detalle, stock, reservado }: { p: ProductoInv; detalle: string; stock: number; reservado: number }) {
  return (
    <>
      {p.foto ? <img src={urlFoto(p.foto)} alt="" loading="lazy" className="h-14 w-14 shrink-0 rounded-xl object-cover" /> : <span className="grid h-14 w-14 shrink-0 place-items-center rounded-xl bg-lila text-violeta" title="Sin publicar"><ImageOff className="h-5 w-5" aria-label="Sin foto" /></span>}
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 text-[14px] font-bold leading-tight text-tinta">{p.titulo}</span>
        <span className="block truncate text-[12px] text-carbon-500">{detalle}</span>
        <span className="block truncate text-[12px] text-carbon-500">{p.sku || 'Sin SKU'}{!p.foto ? ' · Sin publicar' : p.estado === 'pausada' ? ' · Pausado' : ''}</span>
      </span>
      <span className="flex shrink-0 flex-col items-end gap-0.5">
        <b className="text-[13.5px] text-violeta">{gs(p.precio)}</b>
        <Stock n={stock} />
        {reservado > 0 && <span className="text-[11.5px] text-carbon-500">{reservado} reserv.</span>}
      </span>
    </>
  );
}
