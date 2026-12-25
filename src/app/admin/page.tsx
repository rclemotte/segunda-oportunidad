import { Banknote, Coins, Eye, Shirt, ShieldCheck, ShoppingBag, Store, TrendingUp, UserPlus, Users } from 'lucide-react';
import { esSocio, requerirAdmin } from '@/lib/sesion';
import { gs } from '@/lib/format';
import { ESTADOS_PEDIDO, nombreEnvio } from '@/lib/catalogo';
import { ESTADOS_NO_VENTA } from '@/lib/ventas';
import { traerTodas } from '@/lib/panelVendedor';
import { cargarPendientes, insigniasAdmin, rutaPagos } from '@/lib/panelAdmin';
import { porSemanas } from '@/lib/semanas';
import { Semaforo } from '@/components/Semaforo';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { ActualizarSolo } from '@/components/vendedor/ActualizarSolo';
import { AvisosPanel, type AvisoPanel } from '@/components/vendedor/AvisosPanel';
import { Promociones, type Promo } from '@/components/vendedor/Promociones';
import { VentasSemanales } from '@/components/vendedor/VentasSemanales';
import { FilaPedido } from '@/components/panel/FilaPedido';
import { MasVendidos } from '@/components/panel/MasVendidos';
import { Numeros, periodoElegido } from '@/components/panel/Numeros';
import { Seccion } from '@/components/panel/Seccion';
import { TarjetaPanel } from '@/components/panel/TarjetaPanel';
import { AccesosAdmin } from './AccesosAdmin';

const DIA = 86400000;

type Venta = {
  id: string;
  estado: string;
  subtotal_gs: number;
  comision_gs: number;
  creado_en: string;
  metodo_envio: string;
  ciudad_destino: string;
  compras: { numero: number } | null;
  pedido_items: { prenda_id: string; titulo: string; foto: string | null; precio_gs: number }[];
};
type CompraPorValidar = { id: string; numero: number; total_gs: number; creado_en: string; nombre_contacto: string; pedidos: { pedido_items: { titulo: string; foto: string | null }[] }[] };
type DiaActividad = { registros: number; ingresaron: number; vendedores: number; publicaciones: number };

const miles = (n: number) => n.toLocaleString('es-PY').replace(/,/g, '.');
const cuantos = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/** Inicio del panel de administración: qué espera a Pasamanos, cómo viene la venta y los accesos a cada sección. */
export default async function InicioAdmin({ searchParams }: { searchParams: { periodo?: string } }) {
  const { supabase, perfil } = await requerirAdmin();
  const ahora = Date.now();
  const dias = periodoElegido(searchParams.periodo);

  // Si a la base le falta alguna migración, esa consulta viene vacía y el inicio sigue andando sin ese dato
  const [socio, p, saldos, montos, recientes, { count: publicadas }, { data: porValidar }, { data: actividad }, { data: embudo }] = await Promise.all([
    esSocio(supabase),
    cargarPendientes(supabase),
    traerTodas<{ disponible_gs: number; retenido_gs: number }>((a, b) =>
      supabase.from('saldos_vendedor').select('disponible_gs, retenido_gs').or('disponible_gs.gt.0,retenido_gs.gt.0').order('vendedor_id').range(a, b),
    ),
    traerTodas<{ subtotal_gs: number }>((a, b) =>
      supabase.from('pedidos').select('subtotal_gs').not('estado', 'in', `(${ESTADOS_NO_VENTA.join(',')})`).order('id').range(a, b),
    ),
    // Alcanza para los 90 días y las 8 semanas del gráfico
    traerTodas<Venta>((a, b) =>
      supabase
        .from('pedidos')
        .select('id, estado, subtotal_gs, comision_gs, creado_en, metodo_envio, ciudad_destino, compras(numero), pedido_items(prenda_id, titulo, foto, precio_gs)')
        .not('estado', 'in', `(${ESTADOS_NO_VENTA.join(',')})`)
        .gte('creado_en', new Date(ahora - 90 * DIA).toISOString())
        .order('creado_en', { ascending: false })
        .order('id')
        .range(a, b),
    ),
    supabase.from('catalogo').select('id', { count: 'exact', head: true }).eq('estado', 'activa'),
    supabase
      .from('compras')
      .select('id, numero, total_gs, creado_en, nombre_contacto, pedidos(pedido_items(titulo, foto))')
      .eq('estado_pago', 'en_revision')
      .order('creado_en')
      .limit(3),
    supabase.rpc('admin_actividad', { p_dias: dias }),
    supabase.rpc('admin_embudo', { p_dias: dias }),
  ]);

  const suma = <T,>(filas: T[], campo: (f: T) => number) => filas.reduce((s, f) => s + Number(campo(f)), 0);
  const porTransferir = saldos.filter((s) => s.disponible_gs > 0);
  const pagosOtros = p.pagos.suscripciones + p.pagos.ads + p.pagos.envios;
  const pendientes = p.pagos.compras + pagosOtros + p.totalTareas + p.trabados;

  const avisos: AvisoPanel[] = [];
  if (p.trabados)
    avisos.push({ id: 'trabados', tipo: 'alerta', href: '/admin/pagos', texto: <><b>{p.trabados === 1 ? '1 pedido no avanza' : `${p.trabados} pedidos no avanzan`}</b> hace varias horas. Mirá en qué paso quedaron.</> });
  if (p.totalTareas)
    avisos.push({ id: 'tareas', tipo: 'alerta', href: '/admin/tareas', texto: <><b>{cuantos(p.totalTareas, 'tarea espera', 'tareas esperan')} una decisión:</b> incidencias, entregas en revisión, reembolsos o retiros.</> });
  if (pagosOtros)
    avisos.push({
      id: 'pagos',
      tipo: 'info',
      href: rutaPagos({ ...p.pagos, compras: 0 }),
      texto: <><b>{cuantos(pagosOtros, 'pago', 'pagos')} de planes, anuncios o envíos</b> por validar.</>,
    });
  if (p.vendedores)
    avisos.push({ id: 'vendedores', tipo: 'info', href: '/admin/vendedores', texto: <><b>{cuantos(p.vendedores, 'vendedor espera', 'vendedores esperan')}</b> que revises su cédula y su cuenta.</> });
  if (p.fotos)
    avisos.push({ id: 'fotos', tipo: 'info', href: '/admin/prendas', texto: <><b>{cuantos(p.fotos, 'publicación', 'publicaciones')} con fotos dudosas</b> por revisar.</> });
  if (p.denuncias)
    avisos.push({ id: 'denuncias', tipo: 'alerta', href: '/admin/ads/denuncias', texto: <><b>{cuantos(p.denuncias, 'denuncia', 'denuncias')} de anuncios</b> sin resolver.</> });
  if (p.abusosClub)
    avisos.push({ id: 'abusos', tipo: 'alerta', href: '/admin/club?tab=abusos', texto: <><b>{cuantos(p.abusosClub, 'posible abuso', 'posibles abusos')} del Club</b> para revisar.</> });

  const delPeriodo = recientes.filter((v) => new Date(v.creado_en).getTime() >= ahora - dias * DIA);
  const vendido = suma(delPeriodo, (v) => v.subtotal_gs);
  const act = ((actividad as { dias?: DiaActividad[] } | null)?.dias ?? null) as DiaActividad[] | null;
  const deActividad = (campo: keyof DiaActividad) => (act ? miles(suma(act, (d) => d[campo])) : '—');
  const pasos = (embudo as { totales?: { visita: number; aprobada: number } } | null)?.totales;
  const conversion = pasos && pasos.visita > 0 ? `${((pasos.aprobada / pasos.visita) * 100).toLocaleString('es-PY', { maximumFractionDigits: 1 })}%` : '—';

  const { recientes: de8Semanas, semanas } = porSemanas(recientes, ahora, (v) => v.creado_en, (v) => v.subtotal_gs);
  const compras = (porValidar ?? []) as unknown as CompraPorValidar[];

  const promos: Promo[] = [
    { id: 'multiplica', titulo: 'Promociones y Multiplica', href: '/admin/promociones', texto: 'Presupuesto, aporte de Pasamanos y ofertas de precio' },
    { id: 'club', titulo: 'Pasamanos Club', href: p.club ? '/admin/club?tab=solicitudes' : '/admin/club', texto: p.club ? `${cuantos(p.club, 'pedido', 'pedidos')} de tiendas por revisar` : 'Tiendas Club, beneficios y puntos' },
    { id: 'bancos', titulo: 'Campañas bancarias', href: '/admin/financieras/promociones', texto: 'Promociones de bancos y cooperativas' },
    { id: 'ads', titulo: 'Pasamanos Ads', href: p.ads ? '/admin/ads/campanas?f=revision' : '/admin/ads', texto: p.ads ? `${cuantos(p.ads, 'campaña o anunciante', 'campañas o anunciantes')} por revisar` : 'Campañas, espacios e ingresos' },
    { id: 'historias', titulo: 'Historias de tiendas', href: '/admin/historias', texto: 'Las que están en el aire ahora' },
  ];

  return (
    <div>
      <ActualizarSolo generado={ahora} />
      <TarjetaPanel
        rotulo="Administración"
        nombre={perfil?.nombre?.split(' ')[0] || 'Pasamanos'}
        icono={ShieldCheck}
        pendientes={pendientes}
        textoPendientes={pendientes === 1 ? 'pendiente' : 'pendientes'}
        principal={{ titulo: 'Para transferir a vendedores', valor: gs(suma(porTransferir, (s) => s.disponible_gs)) }}
        accion={{ texto: 'Liquidaciones', href: '/admin/liquidaciones' }}
        datos={[
          ['Retenido', gs(suma(saldos, (s) => s.retenido_gs))],
          ['Vendido', gs(suma(montos, (m) => m.subtotal_gs))],
          ['Publicadas', miles(publicadas ?? 0)],
        ]}
      />

      <AvisosPanel avisos={avisos} />

      {compras.length > 0 && (
        <Seccion
          id="por-validar"
          titulo={`Pagos por validar (${p.pagos.compras})`}
          nota="Máximo 10 minutos por pago"
          ver={{ texto: 'Ver todos', href: '/admin/pagos' }}
        >
          <ul className="tarjeta divide-y divide-violeta-100 px-3.5">
            {compras.map((c) => {
              const items = c.pedidos.flatMap((x) => x.pedido_items);
              return (
                <FilaPedido
                  key={c.id}
                  href={`/admin/pagos#c-${c.id}`}
                  foto={items[0]?.foto}
                  titulo={`#${c.numero} · ${items.map((i) => i.titulo).join(', ')}`}
                  dato={gs(c.total_gs)}
                  estado={<Semaforo desde={c.creado_en} etiqueta="esperando" />}
                  nota={c.nombre_contacto}
                />
              );
            })}
          </ul>
        </Seccion>
      )}

      <Numeros
        base="/admin"
        dias={dias}
        datos={[
          { titulo: 'Ventas', valor: gs(vendido), icono: ShoppingBag, href: '/admin/ventas' },
          { titulo: 'Comisión', valor: gs(suma(delPeriodo, (v) => v.comision_gs)), icono: Coins, href: '/admin/reportes' },
          { titulo: 'Prendas vendidas', valor: miles(suma(delPeriodo, (v) => v.pedido_items.length)), icono: Shirt, href: '/admin/analisis?ver=ventas' },
          { titulo: 'Registros', valor: deActividad('registros'), icono: UserPlus, href: '/admin/actividad' },
        ]}
        tituloDetalles="Visitas, tiendas y publicaciones"
        detalles={[
          { titulo: 'Visitantes', nota: 'personas distintas que entraron a la web', valor: pasos ? miles(pasos.visita) : '—', icono: Eye, href: '/admin/embudo' },
          { titulo: 'Conversión', nota: 'de cada 100 visitantes, cuántos compraron', valor: conversion, icono: TrendingUp, href: '/admin/embudo' },
          { titulo: 'Compra promedio', nota: 'por pedido, sin el envío', valor: delPeriodo.length ? gs(Math.round(vendido / delPeriodo.length)) : '—', icono: Banknote, href: '/admin/analisis' },
          { titulo: 'Vendedores nuevos', nota: `en los últimos ${dias} días`, valor: deActividad('vendedores'), icono: Store, href: '/admin/analisis?ver=vendedores' },
          { titulo: 'Publicaciones nuevas', nota: `en los últimos ${dias} días`, valor: deActividad('publicaciones'), icono: Shirt, href: '/admin/analisis?ver=publicaciones' },
          { titulo: 'Iniciaron sesión', nota: 'cada persona cuenta una vez', valor: deActividad('ingresaron'), icono: Users, href: '/admin/actividad' },
        ]}
      />

      <AccesosAdmin socio={socio} insignias={insigniasAdmin(p, porTransferir.length)} rutaPagos={rutaPagos(p.pagos)} />

      <Promociones promos={promos} />

      <Seccion id="ventas-semana" titulo="Ventas por semana" nota="Últimas 8 semanas" ver={{ texto: 'Ver más', href: '/admin/analisis?ver=ventas' }}>
        {de8Semanas.length ? (
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-[1.5fr_1fr]">
            <VentasSemanales semanas={semanas} />
            <MasVendidos ventas={de8Semanas} />
          </div>
        ) : (
          <p className="tarjeta p-4 text-[13px] text-carbon-500">No hubo ventas en las últimas 8 semanas. Cuando apruebes un pago, la venta aparece acá.</p>
        )}
      </Seccion>

      {recientes.length > 0 && (
        <Seccion id="ultimas" titulo="Últimas ventas" ver={{ texto: 'Ver todas', href: '/admin/pedidos?ver=todos' }}>
          <ul className="tarjeta divide-y divide-violeta-100 px-3.5">
            {recientes.slice(0, 3).map((v) => (
              <FilaPedido
                key={v.id}
                href={v.estado === 'entregado' ? '/admin/pedidos?ver=todos' : '/admin/pedidos'}
                foto={v.pedido_items[0]?.foto}
                titulo={`#${v.compras?.numero ?? ''} · ${v.pedido_items.map((i) => i.titulo).join(', ')}`}
                dato={gs(v.subtotal_gs)}
                estado={<Etiqueta tono={ESTADOS_PEDIDO[v.estado]?.tono}>{ESTADOS_PEDIDO[v.estado]?.nombre}</Etiqueta>}
                nota={`${nombreEnvio(v.metodo_envio)}${v.ciudad_destino ? ` a ${v.ciudad_destino}` : ''}`}
              />
            ))}
          </ul>
        </Seccion>
      )}
    </div>
  );
}
