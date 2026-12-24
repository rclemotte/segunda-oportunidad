'use client';

import Link from 'next/link';
import { Bell, Heart, LayoutGrid, MessageCircle, Search, ShoppingBag, User } from 'lucide-react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { CATEGORIAS } from '@/lib/catalogo';
import { Logo } from './Logo';
import { useTienda } from './TiendaProvider';
import { useState } from 'react';

export function Encabezado({
  logueado,
  esAdmin,
  esLogistica,
  esTransportadora = false,
  avisos = 0,
  mensajes = 0,
}: {
  logueado: boolean;
  esAdmin: boolean;
  esLogistica: boolean;
  esTransportadora?: boolean;
  avisos?: number;
  mensajes?: number;
}) {
  const { carrito, favoritos } = useTienda();
  const router = useRouter();
  const params = useSearchParams();
  const [q, setQ] = useState(params.get('q') ?? '');
  const ruta = usePathname();
  // Fila de categorías (escritorio) solo en las páginas de compra
  const conCategorias = !['/admin', '/logistica', '/transportadora', '/vender', '/checkout', '/proveedor'].some((r) => ruta.startsWith(r));

  function buscar(e: React.FormEvent) {
    e.preventDefault();
    router.push(q.trim() ? `/buscar?q=${encodeURIComponent(q.trim())}` : '/buscar');
  }

  return (
    <header className="sticky top-0 z-30 border-b border-violeta-100 bg-white/90 backdrop-blur">
      <div className="contenedor flex h-16 items-center gap-2 md:gap-4">
        <Link href="/" aria-label="Inicio" className="min-w-0 shrink md:shrink-0">
          <Logo className="max-w-full object-contain object-left" />
        </Link>

        {/* En las páginas de compra estos links van en la fila de categorías */}
        <nav className="sin-scroll ml-2 hidden min-w-0 items-center overflow-x-auto gap-4 whitespace-nowrap text-sm font-semibold text-carbon md:flex lg:ml-4 lg:gap-6">
          {!conCategorias && <Links />}
          {esLogistica && <Link href="/logistica" className="text-violeta">Logística</Link>}
          {esTransportadora && <Link href="/transportadora" className="text-violeta">Envíos</Link>}
          {esAdmin && <Link href="/admin" className="text-violeta">Admin</Link>}
        </nav>

        <form onSubmit={buscar} className="ml-auto hidden min-w-[130px] max-w-md flex-1 md:block">
          <label className="relative block">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-carbon-300" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="¿Qué estás buscando hoy?"
              className="h-11 w-full rounded-xl border border-violeta-100 bg-violeta-50 pl-10 pr-4 text-sm outline-none transition placeholder:text-carbon-500 focus:border-violeta-300 focus:bg-white focus:ring-4 focus:ring-violeta/10"
            />
          </label>
        </form>

        <div className="ml-auto flex shrink-0 items-center min-[380px]:gap-1 md:ml-0">
          {logueado && (
            <Link href="/mensajes" className="relative grid h-10 w-9 place-items-center rounded-full hover:bg-lavanda min-[360px]:w-10" aria-label="Mensajes">
              <MessageCircle className="h-[22px] w-[22px] text-violeta" />
              {mensajes > 0 && <Punto n={mensajes} aviso />}
            </Link>
          )}
          {logueado && (
            <Link href="/cuenta/avisos" className="relative grid h-10 w-9 place-items-center rounded-full hover:bg-lavanda min-[360px]:w-10" aria-label="Avisos">
              <Bell className="h-[22px] w-[22px] text-violeta" />
              {avisos > 0 && <Punto n={avisos} aviso />}
            </Link>
          )}
          <Link href="/favoritos" className="relative grid h-10 w-9 place-items-center rounded-full hover:bg-lavanda min-[360px]:w-10 lg:w-9" aria-label="Favoritos">
            <Heart className="h-[22px] w-[22px] text-violeta" />
            {favoritos.length > 0 && <Punto n={favoritos.length} />}
          </Link>
          <Link href="/favoritos" className="mr-2 hidden text-[13px] font-semibold text-carbon hover:text-violeta lg:block">Favoritos</Link>
          <Link href="/carrito" className="relative grid h-10 w-9 place-items-center rounded-full hover:bg-lavanda min-[360px]:w-10 lg:w-9" aria-label="Carrito">
            <ShoppingBag className="h-[22px] w-[22px] text-violeta" />
            {carrito.length > 0 && <Punto n={carrito.length} />}
          </Link>
          <Link href="/carrito" className="mr-2 hidden text-[13px] font-semibold text-carbon hover:text-violeta lg:block">Carrito</Link>
          <Link
            href={logueado ? '/cuenta' : '/ingresar'}
            className="hidden h-10 w-10 place-items-center rounded-full bg-violeta-50 hover:bg-lavanda md:grid"
            aria-label="Mi cuenta"
          >
            <User className="h-[22px] w-[22px] text-violeta" />
          </Link>
        </div>
      </div>
      {/* En la ficha del producto el celular no muestra el buscador (como en la referencia de Ángel): la foto queda más arriba */}
      {conCategorias && ruta !== '/buscar' && !ruta.startsWith('/prenda/') && (
        <form onSubmit={buscar} className="contenedor pb-3 md:hidden">
          <label className="relative block">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-carbon-500" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="¿Qué estás buscando hoy?"
              className="h-11 w-full rounded-full border border-violeta-100 bg-violeta-50 pl-10 pr-4 text-sm outline-none placeholder:text-carbon-500 focus:border-violeta-300 focus:bg-white focus:ring-4 focus:ring-violeta/10"
            />
          </label>
        </form>
      )}
      {conCategorias && (
        <nav className="sin-scroll contenedor hidden h-11 items-center gap-5 overflow-x-auto whitespace-nowrap text-[13.5px] font-semibold text-carbon md:flex lg:gap-6">
          <Link href="/buscar" className="flex shrink-0 items-center gap-2 rounded-xl bg-violeta-50 px-3 py-1.5 font-bold text-tinta hover:bg-lila">
            <LayoutGrid className="h-4 w-4 text-violeta" /> Categorías
          </Link>
          {CATEGORIAS.map((c) => (
            <Link key={c.slug} href={`/buscar?categoria=${c.slug}`} className="hover:text-violeta">
              {c.nombre}
            </Link>
          ))}
          <Link href="/buscar?origen=outlet" className="hover:text-violeta">Outlet</Link>
          <span className="ml-auto flex items-center gap-5 border-l lg:gap-6 border-violeta-100 pl-6">
            <Links />
          </span>
        </nav>
      )}
    </header>
  );
}

function Links() {
  return (
    <>
      <Link href="/club" className="flex items-center gap-1 hover:text-violeta">
        Club <span className="rounded-md bg-lila px-1.5 text-[10px] font-extrabold text-violeta-700">✦</span>
      </Link>
      <Link href="/vender" className="hover:text-violeta">Vender</Link>
      <Link href="/como-funciona" className="hidden hover:text-violeta lg:block">Cómo funciona</Link>
    </>
  );
}

/** Contador sobre un ícono: rojo = novedades sin leer (avisos, mensajes); violeta = lo que la persona guardó. */
function Punto({ n, aviso = false }: { n: number; aviso?: boolean }) {
  return (
    <span className={`absolute right-0 top-0.5 grid h-[18px] min-w-[18px] place-items-center rounded-full px-1 text-[11px] font-extrabold text-white ring-2 ring-white ${aviso ? 'bg-insignia' : 'bg-violeta'}`}>
      {n > 99 ? '99+' : n}
    </span>
  );
}
